"use strict";
const {test}=require('node:test'),assert=require('node:assert/strict');
const commands=require('../pokemon-center-commands.js'),undo=require('../undo-commands.js'),timing=require('../provisional-declaration-runtime.js');
function fixture(){const g={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},log:[],moneyLedger:[],
 players:[{id:'a',siteUserId:'actor',name:'A',balance:20000,inventory:[],pokemonCenterCredit:1000}],pokemonRecords:[{id:'p',trainerId:'a',name:'Rotom-Wash',currentSpecies:'Rotom-Wash',status:'Released',rosterType:'Released',releasedSeries:'Kanto',releasedGym:2}],
 pokemonCenterSessions:[{id:'center',playerId:'a',series:'Kanto',gym:3,status:'active',centerCredit:1000,actionVisitId:'visit',services:[]}]}};
 const gym=timing.actionGymState(g.state,{create:true});gym.turnOrderPlayerIds=['a'];gym.actionOperations=[{id:'op',status:'resolving',playerId:'a',linkedFeatureSessionId:'center'}];gym.activeActionOperationId='op';return g;}
const cmd=(g,command)=>({command,playerId:'a',pokemonId:'p',requestId:command+g.version,expectedVersion:g.version});
test('Debt still permits covered restoration, free treatment and Platinum Immunity but not paid upgrades',()=>{
 let g=fixture(),p=g.state.players[0],v=g.state.pokemonCenterSessions[0];
 p.balance=-3000;p.nerfs=['Curse one'];
 Object.assign(v,{centerPlatinum:true,restorationCredit:4000,freeTreatmentTypes:[],freeTreatmentCount:0});
 const before=structuredClone(g.state);
 for(const [command,fields] of [['restore',{}],['treat',{targetId:'player::0',treatmentType:'curse'}],['immunity',{}]]){
  const c={...cmd(g,command),...fields},r=commands.execute(g,'actor',c,'now');
  assert.ok(r.ok,r.error);g=JSON.parse(JSON.stringify(r.game));
  assert.ok(commands.execute(g,'actor',c,'retry').duplicate);
  assert.equal(g.state.players[0].balance,-3000);
 }
 assert.equal(g.state.players[0].inventory.length,1);
 assert.equal(g.state.pokemonRecords[0].status,'Active');
 assert.equal(g.state.pokemonCenterSessions[0].restorationCredit,1000);
 assert.match(commands.execute(g,'actor',cmd(g,'immunity'),'now').error,/Insufficient/);
 for(let i=0;i<3;i++){
  const d=g.undoFoundation.decisions.findLast(row=>row.status==='available');
  const r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+i,expectedVersion:g.version},'later');
  assert.ok(r.ok,r.error);g=r.game;
 }
 assert.deepEqual(g.state.players,before.players);
 assert.deepEqual(g.state.pokemonRecords,before.pokemonRecords);
});
test('LC and LC Elite use the highest reachable evolution, before discounts, without evolving the release',()=>{
 const branch={seriesEvolutionLockSpeciesId:'136',seriesEvolutionLockSpeciesName:'Flareon',seriesEvolutionLockSeriesId:'Kanto'};
 const cases=[
  ['Charmander',1000],['Gible',4000],['Gabite',4000],['Eevee',3000],
  ['Eevee',1000,branch],['Eevee',3000,{...branch,seriesEvolutionLockSeriesId:'Johto'}],
  ['Eevee',2000,{},['Ultra','Poke']],['Gible',1000,{},['Great']],
  ['Gible',1000,{},['LC']],['Magikarp',3000],
  ['Garchomp',4000,{temporarySpeciesOverlay:{status:'active',speciesName:'Gible'}},['LC']],
 ];
 for(const [name,expected,fields={},limits=[]] of cases){
  const g=fixture(),s=g.state,p=s.pokemonRecords[0];
  Object.assign(p,{name,currentSpecies:name,...fields});
  s.lingeringStatuses=limits.map(maximumEvolutionTier=>({type:'evolutionary-ceiling',targetPokemonId:p.id,maximumEvolutionTier,status:'active',series:'Kanto'}));
  s.pokemonCenterSessions[0].centerCredit=0;s.players[0].pokemonCenterCredit=0;
  const c=cmd(g,'restore'),r=commands.execute(g,'actor',c,'now');
  assert.ok(r.ok,r.error);
  const saved=JSON.parse(JSON.stringify(r.game)),restored=saved.state.pokemonRecords[0];
  assert.equal(saved.state.players[0].balance,20000-expected,name+' '+limits);
  assert.equal(restored.id,p.id);assert.equal(restored.currentSpecies,name);
  assert.deepEqual(saved.state.lingeringStatuses,s.lingeringStatuses);
  assert.ok(commands.execute(saved,'actor',c,'again').duplicate);
 }
});
test('Rescue Week, Center credit and Sale Week follow LC pricing before charging cash',()=>{
 const g=fixture();
 Object.assign(g.state.pokemonRecords[0],{name:'Gible',currentSpecies:'Gible'});
 g.state.modifierInstances=['rescue-week','sale-week'].map(id=>({id,modifierId:id,gymKey:'Kanto:G3',status:'active'}));
 const r=commands.execute(g,'actor',cmd(g,'restore'),'now');
 assert.ok(r.ok,r.error);
 assert.equal(r.game.state.moneyLedger[0].amount,-500);
 assert.equal(r.game.state.players[0].pokemonCenterCredit,0);
});
test('Center restoration waits for recovery priority on the same release',()=>{
 const g=fixture();g.state.pokemonRecords[0].releasedByEffectId='sale';
 g.state.interactionEvents=[{id:'offer',status:'open',sourceType:'vulture-choice',payload:{releaseId:'sale',releasedIds:['p']}}];
 assert.match(commands.execute(g,'actor',cmd(g,'restore'),'now').error,/pending release recovery/);
 g.state.interactionEvents[0].status='resolved';assert.ok(commands.execute(g,'actor',cmd(g,'restore'),'now').ok);
});
test('M5.3/M5.4 second Center visit composes Rescue Week, global pricing, City Pass and Loyalty with persisted undo',()=>{
 let g=fixture();
 Object.assign(g.state.pokemonRecords[0],{releaseReason:'Host forced release',rosterStatus:'released'});
 const session=g.state.pokemonCenterSessions[0];
 session.locationId='pokemon-center';
 timing.actionGymState(g.state).playerVisits.a=[{id:'prior',locationId:'pokemon-center'},{id:'visit',locationId:'pokemon-center'}];
 g.state.modifierInstances=['rescue-week','cost-of-living','city-pass','loyalty-program'].map(id=>({id,modifierId:id,gymKey:'Kanto:G3',status:'active'}));
 const request=cmd(g,'restore'), result=commands.execute(g,'actor',request,'now');
 assert.equal(result.ok,true,result.error);
 g=JSON.parse(JSON.stringify(result.game));
 assert.equal(g.state.pokemonRecords[0].rosterStatus,'active');
 assert.equal(g.state.players[0].balance,20000);
 assert.deepEqual(g.state.moneyLedger[0].facilityDiscount,{locationId:'pokemon-center',city:500,loyalty:500});
 assert.deepEqual(g.state.moneyLedger[0].gymModifierIds,['rescue-week','cost-of-living','city-pass','loyalty-program']);
 assert.equal(commands.execute(g,'actor',request,'later').duplicate,true);
 const paid=commands.execute(g,'actor',cmd(g,'immunity'),'later');
 assert.equal(paid.ok,true,paid.error);
 assert.equal(paid.game.state.players[0].balance,16000);
 assert.deepEqual(paid.game.state.moneyLedger[0].facilityDiscount,{locationId:'pokemon-center',city:0,loyalty:500});
 const reverted=undo.execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions[0].id,requestId:'m54-center-undo',expectedVersion:g.version},'later');
 assert.equal(reverted.ok,true,reverted.error);
 assert.equal(reverted.game.state.moneyLedger.length,0);
 assert.equal(reverted.game.state.pokemonRecords[0].status,'Released');
 assert.equal(reverted.game.state.pokemonCenterSessions[0].centerCredit,1000);
});

test('Platinum Center keeps restoration credit separate, treats freely and excludes free immunity from escalation',()=>{
 let g=fixture();g.state.pokemonCenterSessions=[];
 const gym=timing.actionGymState(g.state);gym.actionOperations=[];gym.activeActionOperationId='';
 g.state.temporaryVendingEffects=[{type:'upgrade',playerId:'a',locationId:'pokemon-center',series:'Kanto',gym:3,status:'active'}];
 g.state.players[0].nerfs=['Curse one','Curse two','Restricted'];
 g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords[0]),id:'p2'});
 timing.reserveDestination(g.state,{playerId:'a',locationId:'pokemon-center',serviceId:'pokemon-center-visit',actionNumber:1,requestId:'reserve'},'now');
 const original=structuredClone(g.state.players[0]);
 const run=(command,extra={})=>{const r=commands.execute(g,'actor',{...cmd(g,command),...extra},'now');assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));};
 run('start');assert.equal(g.state.pokemonCenterSessions[0].restorationCredit,4000);
 for(const type of ['curse','curse','restrict'])run('treat',{treatmentType:type,targetId:'player::0'});
 assert.equal(g.state.players[0].balance,20000);assert.equal(g.state.pokemonCenterSessions[0].centerCredit,1000);
 run('immunity');assert.equal(g.state.pokemonCenterSessions[0].emergencyImmunityCount,0);assert.equal(g.state.players[0].balance,20000);
 assert.equal(g.state.pokemonCenterSessions[0].restorationCredit,4000);
 run('immunity');assert.equal(g.state.players[0].balance,17000);assert.equal(g.state.pokemonCenterSessions[0].restorationCredit,4000);
 run('immunity');assert.equal(g.state.players[0].balance,11000);
 run('restore');assert.equal(g.state.pokemonCenterSessions[0].restorationCredit,1000);assert.equal(g.state.players[0].balance,11000);
 run('restore',{pokemonId:'p2'});assert.equal(g.state.pokemonCenterSessions[0].restorationCredit,0);assert.equal(g.state.players[0].balance,9000);
 for(const key of ['centerPlatinum','restorationCredit','platinumImmunityUsed']){const forged=structuredClone(g.state);delete forged.pokemonCenterSessions[0][key];assert.ok(commands.snapshotConflict(g,forged));}
 for(let i=0;i<9;i++){
  const d=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1),r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'platinum-undo-'+i,expectedVersion:g.version},'later');
  assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));
 }
 assert.deepEqual(g.state.players[0],original);assert.equal(g.state.pokemonCenterSessions.length,0);assert.ok(g.state.pokemonRecords.every(p=>p.status==='Released'));
 g.state.gym=4;assert.match(commands.execute(g,'actor',cmd(g,'start'),'later').error,/unavailable this Gym/);
});
test('Center immunity escalates, consumes credit once, persists expiration and supports host undo',()=>{
 let g=fixture(),c=cmd(g,'immunity'),r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(g.state.players[0].balance,17000);assert.equal(g.state.players[0].inventory[0].expiresAtGym,3);assert.equal(commands.execute(g,'actor',c,'now').duplicate,true);
 r=commands.execute(g,'actor',cmd(g,'immunity'),'later');assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.state.players[0].balance,11000);
 for(let i=0;i<2;i++){g=JSON.parse(JSON.stringify(g));const d=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo'+i,expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);g=r.game;}
 assert.equal(g.state.players[0].balance,20000);assert.equal(g.state.players[0].inventory.length,0);assert.equal(g.state.pokemonCenterSessions[0].centerCredit,1000);
});
test('Center restoration validates release eligibility and reverses roster and payment',()=>{
 let g=fixture(),r=commands.execute(g,'actor',cmd(g,'restore'),'now');assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(g.state.pokemonRecords[0].status,'Active');assert.ok(g.state.players[0].pokemonIds.includes('p'));
 const d=g.undoFoundation.decisions[0];r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);
 assert.equal(r.game.state.pokemonRecords[0].status,'Released');assert.equal(r.game.state.players[0].balance,20000);
 for(const mutation of [p=>Object.assign(p,{releaseReason:'Blood Price',unrecoverable:true}),p=>Object.assign(p,{releaseReason:'Purge',unrecoverable:true}),p=>p.releaseReason='Graveyard',p=>p.releasedGym=1,p=>p.releasedSeries='Johto',p=>p.trainerId='rival']){
  const bad=fixture();mutation(bad.state.pokemonRecords[0]);assert.equal(commands.execute(bad,'actor',cmd(bad,'restore'),'now').status,409);
 }
 assert.equal(commands.execute(fixture(),'host',cmd(fixture(),'restore'),'now').status,403);
 const forged=structuredClone(g.state);forged.pokemonCenterSessions[0].restorationUsed=false;assert.ok(commands.snapshotConflict(g,forged));
});

test('Center start awards Care Package once, validates reservation and reverses the Action',()=>{
 let g=fixture();g.state.pokemonCenterSessions=[];
 const gym=timing.actionGymState(g.state);gym.actionOperations=[];gym.activeActionOperationId='';
 g.state.gymResults=[{series:'Kanto',gym:2,placements:[{playerId:'a',record:'0-4'}]}];
 g.state.lingeringStatuses=[1,2,3].map(i=>({id:'curse'+i,isCurse:true,status:i===1?'removed':'active',series:'Kanto',gym:2,targetPlayerId:'a'}));
 const reserve=g=>timing.reserveDestination(g.state,{playerId:'a',locationId:'pokemon-center',serviceId:'pokemon-center-visit',actionNumber:1,requestId:'reserve'},'now');
 assert.equal(commands.execute(g,'actor',cmd(g,'start'),'now').status,409);
 assert.equal(reserve(g).ok,true);
 let r=commands.execute(g,'actor',cmd(g,'start'),'now');assert.equal(r.ok,true,r.error);const original=g;g=r.game;
 assert.equal(g.state.players[0].momentum,2);assert.equal(g.state.players[0].inventory.length,3);assert.equal(g.state.players[0].pokemonCenterCredit,7000);
 assert.equal(g.state.pokemonCenterSessions[0].carePackageLevel,3);
 assert.equal(commands.execute(g,'actor',cmd(original,'start'),'now').duplicate,true);
 for(const mutate of [s=>s.pokemonCenterSessions[0].carePackageLevel=1,s=>timing.actionGymState(s).playerVisits.a=[]]){const forged=structuredClone(g.state);mutate(forged);assert.ok(commands.snapshotConflict(g,forged));}
 const d=g.undoFoundation.decisions[0];r=undo.execute(JSON.parse(JSON.stringify(g)),'host',{command:'undo',decisionId:d.id,requestId:'undo-start',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);
 assert.deepEqual(r.game.state.players[0],original.state.players[0]);assert.equal(timing.actionUsed(timing.actionGymState(r.game.state),'a',r.game.state),0);
 assert.equal(reserve(r.game).ok,true);r=commands.execute(r.game,'actor',cmd(r.game,'start'),'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].inventory.length,3);
});
test('Care Package checks previous Gym, actual brought instance, distinct Curse applications and prior claim',()=>{
 const {careLevel}=require('../pokemon-center-visit.js');const s=fixture().state;
 s.gymResults=[{series:'Kanto',gym:2,placements:[{playerId:'a',wins:1,losses:3}]}];
 s.battleTeams={'Kanto:G2':{a:{lockedSlots:[{pokemonRecordId:'brought'}]}}};
 s.lingeringStatuses=['brought','brought','bench'].map((id,i)=>({id:'c'+i,isCurse:true,status:'removed',series:'Kanto',gym:2,targetPokemonId:id,sourceEffectId:i<2?'same':'other'}));
 assert.equal(careLevel(s,'a',{}),1);assert.equal(careLevel(s,'a',{pokemonCenterCarePackages:[3]}),0);
 s.gymResults[0].gym=1;assert.equal(careLevel(s,'a',{}),0);
});

test('Paid Center treatment removes Trash Talk after Rival loss and undo restores the permanent Silence',()=>{
 const g=fixture(),s=g.state;
 Object.assign(s.pokemonRecords[0],{status:'Active',rosterType:'Active',name:'Abra',currentSpecies:'Abra'});
 s.pokemonCenterSessions[0].freeTreatmentUsed=true;
 s.players.push({id:'r',name:'Former Rival',trainerClass:'Sage',inventory:[]});
 const effects=require('../token-control-effects');
 const result=effects.resolveStandardCurse(s,{tokenId:'silencing-curse',sourceEffectId:'trash',actorPlayerId:'r',targetPokemonId:'p',trashTalk:true},
   {series:'Kanto',gym:1,phase:'action',seriesOrder:['Kanto']});
 assert.equal(result.result,'resolved',result.reason);
 const id=result.statusIds[0],c={...cmd(g,'treat'),treatmentType:'curse',targetId:'lingering::'+id};
 const treated=commands.execute(g,'actor',c,'now');
 assert.ok(treated.ok,treated.error);
 const saved=JSON.parse(JSON.stringify(treated.game));
 assert.ok(commands.execute(saved,'actor',c,'later').duplicate);
 assert.equal(saved.state.players[0].balance,19000);
 assert.equal(saved.state.lingeringStatuses.find(row=>row.id===id).status,'removed');
 const corrected=undo.execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:saved.version},'later');
 assert.ok(corrected.ok,corrected.error);
 assert.equal(corrected.game.state.players[0].balance,20000);
 const restored=corrected.game.state.lingeringStatuses.find(row=>row.id===id);
 assert.equal(restored.duration,'Until Removed');
 assert.ok(effects.statusIsActive(restored,{series:'Kanto',gym:8,phase:'action'}));
});
test('Center treatment validates scopes, charges after free allowance, and restores status and payment',()=>{
 let g=fixture();g.state.players[0].nerfs=['Toxic Curse','Restricted'];
 const treatment=(g,type,id)=>({...cmd(g,'treat'),treatmentType:type,targetId:id});
 let c=treatment(g,'curse','player::0'),r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(g.state.players[0].balance,20000);assert.equal(g.state.pokemonCenterSessions[0].freeTreatmentUsed,true);assert.equal(commands.execute(g,'actor',c,'now').duplicate,true);
 r=commands.execute(g,'actor',treatment(g,'restrict','player::0'),'later');assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(g.state.players[0].balance,19000);assert.equal(g.state.pokemonCenterSessions[0].centerCredit,0);assert.deepEqual(g.state.players[0].nerfs,[]);
 for(let i=0;i<2;i++){g=JSON.parse(JSON.stringify(g));const d=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'treat-undo'+i,expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);g=r.game;}
 assert.deepEqual(g.state.players[0].nerfs,['Toxic Curse','Restricted']);assert.equal(g.state.players[0].balance,20000);
 assert.equal(commands.execute(g,'actor',treatment(g,'curse','pokemon-rule::rival'),'now').status,409);
});
test('Curse Bounty pays the first player-controlled Center cleanse once and reverses with that treatment',()=>{
 let g=fixture();g.state.players[0].nerfs=['Toxic Curse','Second Curse'];
 const instance={id:'modifier:Kanto:G3:curse-bounty',instanceId:'modifier:Kanto:G3:curse-bounty',modifierId:'curse-bounty',gymKey:'Kanto:G3',status:'active',source:'controlled-qa',activationOrder:1,contributesToLoad:true,awardedPlayerIds:[],awards:[]};
 g.modifierEffectLedger={schemaVersion:1,instances:[structuredClone(instance)],receipts:[],events:[]};g.state.modifierInstances=[structuredClone(instance)];
 const treat=game=>commands.execute(game,'actor',{...cmd(game,'treat'),treatmentType:'curse',targetId:'player::0'},'now');
 let r=treat(g);assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.state.players[0].balance,21500);assert.deepEqual(g.state.modifierInstances[0].awardedPlayerIds,['a']);
 r=treat(g);assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.state.players[0].balance,20500);assert.equal(g.state.moneyLedger.filter(row=>row.sourceLabel==='Curse Bounty').length,1);
 const second=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);r=undo.execute(g,'host',{command:'undo',decisionId:second.id,requestId:'bounty-undo-second',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);g=r.game;
 const first=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);r=undo.execute(g,'host',{command:'undo',decisionId:first.id,requestId:'bounty-undo-first',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);
 assert.equal(r.game.state.players[0].balance,20000);assert.deepEqual(r.game.state.modifierInstances[0].awardedPlayerIds,[]);assert.equal(r.game.state.players[0].nerfs.length,2);
});
test('Center treats active lingering and global restrictions; undo blocks changed targets',()=>{
 let g=fixture();Object.assign(g.state.pokemonRecords[0],{status:'Active',rosterType:'Active'});
 g.state.globalPokemonRules={'rotom-wash':{name:'Rotom-Wash',status:'Restricted'}};
 g.state.lingeringStatuses=[{id:'curse',status:'active',isCurse:true,type:'toxic-curse',targetPlayerId:'a',series:'Kanto',gym:3},{id:'expired',status:'expired',isCurse:true,targetPlayerId:'a'}];
 const treat=(g,type,id)=>commands.execute(g,'actor',{...cmd(g,'treat'),treatmentType:type,targetId:id},'now');
 assert.equal(treat(g,'curse','lingering::expired').status,409);
 let r=treat(g,'curse','lingering::curse');assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.state.lingeringStatuses[0].status,'removed');
 r=treat(g,'restrict','global-rule::rotom-wash');assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.state.globalPokemonRules['rotom-wash'].status,'Normal');
 const d=g.undoFoundation.decisions.at(-1);const changed=structuredClone(g);changed.state.globalPokemonRules['rotom-wash'].status='Banned';
 assert.equal(undo.execute(changed,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:changed.version},'later').status,409);
 r=undo.execute(JSON.parse(JSON.stringify(g)),'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.globalPokemonRules['rotom-wash'].status,'Restricted');assert.equal(r.game.state.banlistHistory.length,0);
});

test('Center Full Service gives one free treatment per type and rejects unavailable roster targets',()=>{
 let g=fixture();g.state.pokemonCenterSessions[0].fullService=true;g.state.players[0].nerfs=['Curse','Curse','Restricted'];
 const treat=(game,type,target)=>commands.execute(game,'actor',{...cmd(game,'treat'),treatmentType:type,targetId:target},'now');
 let r=treat(g,'curse','player::0');assert.equal(r.ok,true,r.error);g=r.game;
 r=treat(g,'restrict','player::1');assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.state.players[0].balance,20000);
 g.state.players[0].balance=0;g.state.pokemonCenterSessions[0].centerCredit=0;
 const before=structuredClone(g);assert.equal(treat(g,'curse','player::0').status,409);assert.deepEqual(g,before);
 assert.equal(treat(g,'restrict','pokemon-rule::p').status,409);
 g.state.pokemonRecords[0].status='Active';g.state.pokemonRecords[0].ruleStatus='Restricted';g.state.players[0].balance=5000;
 r=treat(g,'restrict','pokemon-rule::p');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords[0].ruleStatus,'Normal');
 g.state.pokemonRecords[0].trainerId='rival';assert.equal(treat(g,'restrict','pokemon-rule::p').status,409);
});
test('M5.2 Center Subsidy grants two free treatments then uses the $1,000 paid base with causal undo',()=>{
 let g=fixture();g.state.pokemonCenterSessions=[];g.state.players[0].pokemonCenterCredit=0;g.state.players[0].nerfs=['Curse one','Restricted','Curse two'];
 g.state.modifierInstances=[{id:'center-subsidy',modifierId:'center-subsidy',gymKey:'Kanto:G3',status:'active'}];const gym=timing.actionGymState(g.state);gym.actionOperations=[];gym.activeActionOperationId='';
 timing.reserveDestination(g.state,{playerId:'a',locationId:'pokemon-center',serviceId:'pokemon-center-visit',actionNumber:1,requestId:'subsidy-reserve'},'now');
 let r=commands.execute(g,'actor',cmd(g,'start'),'now');assert.equal(r.ok,true,r.error);g=r.game;assert.equal(g.state.pokemonCenterSessions[0].freeTreatmentLimit,2);assert.equal(g.state.pokemonCenterSessions[0].paidTreatmentPrice,1000);
 for(const [type,target] of [['curse','player::0'],['restrict','player::0'],['curse','player::0']]){r=commands.execute(g,'actor',{...cmd(g,'treat'),requestId:'subsidy-'+g.version,treatmentType:type,targetId:target},'now');assert.equal(r.ok,true,r.error);g=r.game;}
 assert.equal(g.state.players[0].balance,19000);assert.equal(g.state.pokemonCenterSessions[0].freeTreatmentCount,2);
 for(let i=0;i<3;i++){const d=g.undoFoundation.decisions.filter(row=>row.status==='available').at(-1);r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'subsidy-undo-'+i,expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);g=r.game;}
 assert.equal(g.state.players[0].balance,20000);assert.equal(g.state.players[0].nerfs.length,3);
});
test('Full Service claim sets the Center entitlement on entry and preserves paid and free treatment undo',()=>{
 let g=fixture();g.state.pokemonCenterSessions=[];
 const gym=timing.actionGymState(g.state);gym.actionOperations=[];gym.activeActionOperationId='';
 const catalog=require('../team-access-context').perkDefinitions;
 const choices=['full-service','quest-log','house-player'].map(id=>{
   const d=catalog.find(row=>row.id===id);assert.equal(d.tier,'C');
   return {perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses};
 });
 g.state.perkSystem={assignments:[],pendingRolls:[{rollId:'offer',playerId:'a',choices,claimed:false}]};
 const claim=require('../perk-commands').execute(g,'actor',{command:'claim',rollId:'offer',perkId:'full-service',playerId:'a',requestId:'claim',expectedVersion:g.version},'now');
 assert.equal(claim.outcome,'claimed',claim.error);g=claim.game;
 g.state.players[0].pokemonCenterCredit=0;g.state.players[0].nerfs=['Curse','Curse','Restricted'];
 timing.reserveDestination(g.state,{playerId:'a',locationId:'pokemon-center',serviceId:'pokemon-center-visit',actionNumber:1,requestId:'reserve'},'now');
 const frozen=structuredClone(g);
 require('../token-control-effects').resolveColdWave(frozen.state,{targetPlayerId:'a',choiceKind:'perks',sourceEffectId:'ice'},{series:'Kanto',gym:3});
 assert.equal(commands.execute(frozen,'actor',cmd(frozen,'start'),'now').game.state.pokemonCenterSessions[0].fullService,false);
 function run(command,extra={}) {
   const input={...cmd(g,command),...extra},result=commands.execute(g,'actor',input,'now');
   assert.equal(result.ok,true,result.error);g=JSON.parse(JSON.stringify(result.game));
   assert.equal(commands.execute(g,'actor',input,'retry').duplicate,true);
 }
 run('start');assert.equal(g.state.pokemonCenterSessions[0].fullService,true);
 for(const type of ['curse','curse','restrict'])run('treat',{treatmentType:type,targetId:'player::0'});
 assert.deepEqual(g.state.pokemonCenterSessions[0].removedStatuses.map(r=>r.free),[true,false,true]);
 assert.equal(g.state.players[0].balance,18000);
 for(let i=0;i<2;i++){
   const decision=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);
   const reverted=undo.execute(g,'host',{command:'undo',decisionId:decision.id,requestId:'undo'+i,expectedVersion:g.version},'later');
   assert.equal(reverted.ok,true,reverted.error);g=reverted.game;
 }
 assert.deepEqual(g.state.pokemonCenterSessions[0].freeTreatmentTypes,['curse']);
 assert.equal(g.state.players[0].balance,20000);
});
test('Center restoration pays only on first application of an active opposing species Curse',()=>{
 const g=fixture();g.state.players[0].perks=['Insurance Fraud'];g.state.players.push({id:'rival',inventory:[]});
 g.state.lingeringStatuses=[{id:'orb',sourceEffectId:'original',actorPlayerId:'rival',type:'curse-toxic-orb',isCurse:true,status:'active',
   series:'Kanto',gym:2,durationGyms:2,applicationScope:'globalSpecies',targetPokemonName:'Rotom-Wash',affectedRosterInstanceIds:['other']}];
 const request=cmd(g,'restore'),r=commands.execute(g,'actor',request,'now');assert.ok(r.ok,r.error);
 const saved=JSON.parse(JSON.stringify(r.game));assert.equal(commands.execute(saved,'actor',request,'later').duplicate,true);
 const payment=saved.state.moneyLedger.find(row=>row.sourceType==='insurance-fraud');assert.equal(payment.amount,3000);assert.equal(payment.sourceEffectId,'original');
 const reversed=undo.execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:saved.version},'later');
 assert.ok(reversed.ok,reversed.error);assert.equal(reversed.game.state.players[0].balance,20000);assert.deepEqual(reversed.game.state.moneyLedger,[]);
 assert.deepEqual(reversed.game.state.pokemonRecords,g.state.pokemonRecords);
});
