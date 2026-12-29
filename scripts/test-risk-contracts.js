'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),R=require('../victory-road-rewards'),C=require('../victory-road-risk-contracts'),E=require('../token-control-effects'),now='2026-12-01T16:00:00Z';
function fixture(slice){const g=require('./pandaemonium-test-fixture').fixture('risk',3,slice);g.state.players.forEach(p=>{p.balance=10000;p.badgePoints=5;});g.state.pokemonRecords=g.state.players.map(p=>({id:p.id+'mon',name:'Pikachu',trainerId:p.id,status:'Active',rosterType:'Active',effectBuffs:[]}));return g;}
function command(g,command,choices){return {command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId:command+JSON.stringify(choices),...(choices!==undefined?{choices}:{})};}
for(const slice of C.types)test(slice+' gifts approved injections, binds downside, retries, reloads and undoes',()=>{
 let g=fixture(slice);g.state.classStateByPlayerId||={};
 for(const p of g.state.players){Object.assign(p,{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-'+p.id});g.state.classStateByPlayerId[p.id]={className:'Ace Trainer',instanceId:'ace-'+p.id,presence:2,presenceGymKey:g.state.series+':G'+g.state.gym};}
 const counters=structuredClone(g.state.classStateByPlayerId);
 let r=R.execute(g,'a',command(g,'choose-risk',[{mode:'reward'}]),now);assert.equal(r.ok,true,r.reason);g=r.game;
 const row=C.candidates(g.state,slice).find(p=>p.trainerId==='b'),choice=slice==='devil-s-contract'?{pokemonId:row.pokemonId,move:row.moves[0],ability:row.abilities[0]}:{pokemonId:row.pokemonId,kind:'ability',trait:row.abilities[0]},c=command(g,'claim',[choice]),before=structuredClone(g);
 r=R.execute(g,'a',c,now);assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);g=JSON.parse(JSON.stringify(r.game));assert.equal(R.execute(g,'a',c,now).duplicate,true);assert.equal(g.state.pokemonRecords.find(p=>p.id==='bmon').effectBuffs.length,slice==='devil-s-contract'?2:1);
 assert.deepEqual(g.state.classStateByPlayerId,counters);assert.equal(g.victoryRoad.rolls[0].rewardStatus,'completed');
 const status=g.state.lingeringStatuses.find(s=>s.type===slice);assert.equal(status[slice==='devil-s-contract'?'targetPokemonId':'targetPlayerId'],slice==='devil-s-contract'?'bmon':'a');assert.equal(g.state.players[0].badgePoints,slice==='no-insurance'?6:5);
 const next={...g.state,gym:2};assert.equal(E.riskContractActive(next,slice,slice==='devil-s-contract'?'bmon':'a'),true);assert.equal(E.riskContractActive(g.state,slice,slice==='devil-s-contract'?'bmon':'a'),false);
 const forged=structuredClone(g.state);forged.lingeringStatuses=[];assert.ok(R.snapshotConflict(g,forged));r=R.execute(g,'host',command(g,'undo-reward'),now);assert.equal(r.ok,true,r.reason);assert.deepEqual(r.game.state.pokemonRecords,before.state.pokemonRecords);assert.equal(r.game.state.players[0].badgePoints,5);assert.equal(r.game.state.lingeringStatuses.length,0);assert.deepEqual(r.game.state.classStateByPlayerId,counters);
});
for(const slice of C.types)test(slice+' taxes the designated recipient once across the whole injection reward',()=>{
 const tax=require('../perk-tax-collector'),g=fixture(slice);
 g.state.players.find(p=>p.id==='a').perks=['Tax Collector'];g.state.players.find(p=>p.id==='b').balance=200;
 tax.open(g.state);tax.current(g.state).marks.push({id:'gift',playerId:'a',targetId:'b',status:'active'});
 const mode=R.execute(g,'a',command(g,'choose-risk',[{mode:'reward'}]),now);assert.ok(mode.ok,mode.reason);
 const row=C.candidates(mode.game.state,slice).find(p=>p.trainerId==='b');
 const choice=slice==='devil-s-contract'?{pokemonId:row.pokemonId,move:row.moves[0],ability:row.abilities[0]}:{pokemonId:row.pokemonId,kind:'ability',trait:row.abilities[0]};
 const claim=command(mode.game,'claim',[choice]);
 const result=R.execute(mode.game,'a',claim,now);assert.ok(result.ok,result.reason);
 const saved=JSON.parse(JSON.stringify(result.game));assert.ok(R.execute(saved,'a',claim,now).duplicate);
 assert.equal(saved.state.players.find(p=>p.id==='b').balance,-550);assert.equal(tax.current(saved.state).charges.length,1);
 assert.equal(saved.state.pokemonRecords.find(p=>p.id===row.pokemonId).effectBuffs.length,slice==='devil-s-contract'?2:1);
 const undo=R.execute(saved,'host',command(saved,'undo-reward'),now);assert.ok(undo.ok,undo.reason);
 assert.deepEqual(undo.game.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(tax.current(undo.game.state).charges,[]);
 assert.equal(undo.game.state.players.find(p=>p.id==='b').balance,200);
});
test('Contract timing crosses Series and uses natural Curse expiry, not extended duration',()=>{
 const state={series:'Johto',gym:1,lingeringStatuses:[{type:'devil-s-contract',status:'active',targetPokemonId:'p',series:'Kanto',gym:9},{type:'no-insurance',status:'active',targetPlayerId:'a',series:'Kanto',gym:9}]};
 assert.equal(E.riskContractActive(state,'devil-s-contract','p'),true);assert.equal(E.riskContractActive({...state,gym:3},'devil-s-contract','p'),true);assert.equal(E.riskContractActive({...state,gym:4},'devil-s-contract','p'),false);
 assert.equal(E.protectionTokenUseReason(state,'a',{family:'Protection'}).length>0,true);assert.equal(E.protectionTokenUseReason({...state,gym:2},'a',{family:'Protection'}),'');assert.equal(E.protectionTokenUseReason(state,'a',{family:'Control'}),'');
});
test('Center species cleansing retains only contracted copies and its original expiry; exact contracted treatment rejects',()=>{
 const g=fixture('devil-s-contract'),s=g.state;s.gym=2;
 s.lingeringStatuses=[{id:'contract',type:'devil-s-contract',status:'active',targetPokemonId:'bmon',series:'Kanto',gym:1,durationGyms:4},{id:'curse',type:'curse-flame-orb',isCurse:true,status:'active',targetPokemonName:'Pikachu',applicationScope:'globalSpecies',series:'Kanto',gym:1,durationGyms:3}];
 const T=require('../pokemon-center-treatment'),p=s.players[0],session={id:'center',centerCredit:0,centerPlatinum:true};s.pokemonCenterSessions=[session];const target=T.targets(s,p,'curse')[0];assert.ok(target);T.treat(g,p,session,{treatmentType:'curse',targetId:target.id},now);
 const curse=s.lingeringStatuses[1],options={state:s,series:s.series,gym:s.gym,seriesOrder:['Kanto','Johto']};assert.equal(curse.durationGyms,3);assert.equal(E.statusAffectsPokemon(curse,s.pokemonRecords[0],options),false);assert.equal(E.statusAffectsPokemon(curse,s.pokemonRecords[1],options),true);assert.equal(T.targets(s,s.players[1],'curse').length,0);assert.equal(E.statusAffectsPokemon(curse,s.pokemonRecords[1],{...options,gym:4}),false);
 const d=g.undoFoundation.decisions[0];assert.equal(T.reason(g,d),'');T.reverse(g,d);assert.equal(s.lingeringStatuses[1].contractRetainedRosterInstanceIds,undefined);
});
module.exports={fixture,command};

test('Center restores only uncontracted Devolve overlays and undo restores the exact copies',()=>{
 const g=fixture('devil-s-contract'),s=g.state;s.gym=2;
 s.pokemonRecords.forEach(p=>{p.temporarySpeciesOverlay={sourceStatusId:'devolve',speciesName:'Pichu'};});
 const before=structuredClone(s.pokemonRecords);
 s.lingeringStatuses=[{id:'contract',type:'devil-s-contract',status:'active',targetPokemonId:'bmon',series:'Kanto',gym:1,durationGyms:4},{id:'devolve',type:'curse-devolve',isCurse:true,status:'active',targetPokemonName:'Pikachu',applicationScope:'globalSpecies',series:'Kanto',gym:1,durationGyms:3,payload:{restorationSnapshots:s.pokemonRecords.map(p=>({rosterInstanceId:p.id,originalTemporarySpeciesOverlay:null}))}}];
 const T=require('../pokemon-center-treatment'),session={id:'center',centerCredit:0,centerPlatinum:true};s.pokemonCenterSessions=[session];
 T.treat(g,s.players[0],session,{treatmentType:'curse',targetId:'lingering::devolve'},now);
 assert.equal(s.pokemonRecords[0].temporarySpeciesOverlay,null);assert.deepEqual(s.pokemonRecords[1],before[1]);
 const decision=g.undoFoundation.decisions[0];assert.equal(T.reason(g,decision),'');T.reverse(g,decision);assert.deepEqual(s.pokemonRecords,before);
});

test('No Insurance rejects actual Protection response and Control declaration without consumption',()=>{
 const g=require('./referee-response-fixture').fixture({counterspell:false});g.state.interactionEvents[0].responses=[];g.state.interactionEvents[0].promptResolutions={};g.state.lingeringStatuses=[{type:'no-insurance',status:'active',targetPlayerId:'a',series:'Kanto',gym:0}];
 const P=require('../referee-priority'),event=g.state.interactionEvents[0],actor=P.ensureInteractionPromptPriority(event,P.currentInteractionPromptStep(event),g.state).currentPriorityPlayerId;g.state.lingeringStatuses[0].targetPlayerId=actor;g.state.players.find(p=>p.id===actor).inventory=[{id:'imm',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'}];
 const before=structuredClone(g),r=require('../referee-response-command').apply(g,{activityId:'root',promptId:'event:root',playerId:actor,inventoryRecordId:'imm',requestId:'blocked',expectedVersion:1},now);assert.equal(r.ok,false);assert.match(r.error,/No Insurance/);assert.deepEqual(g,before);
 g.state.lingeringStatuses[0].targetPlayerId='a';const definition=require('../token-effect-contract').definitionFor('safeguard');const v=require('../token-declaration-legality').validate(g.state,{actorPlayerId:'a',payload:{declaringPlayerId:'a'}},definition,{},g);assert.equal(v.ok,false);assert.match(v.reason,/No Insurance/);
});
test('Full Recovery clears uncontracted copies but retains contracted copies and private marks',()=>{
 const g=fixture('devil-s-contract'),s=g.state;s.gym=2;s.pokemonRecords[1].trainerId='a';s.lingeringStatuses=[{id:'contract',type:'devil-s-contract',status:'active',targetPokemonId:'bmon',series:'Kanto',gym:1,durationGyms:4},{id:'curse',type:'curse-flame-orb',isCurse:true,status:'active',targetPokemonName:'Pikachu',applicationScope:'globalSpecies',series:'Kanto',gym:1,durationGyms:3}];
 s.privateEffectRecords=[{id:'foresight',type:'private-foresight-marker',status:'active',series:s.series,gym:2,selectedRosterInstanceIds:['amon','bmon']}];
 const F=require('../victory-road-full-recovery'),r=F.apply(g,{id:'recovery',playerId:'a',sliceAcceptedAt:now},[],now),curse=r.state.lingeringStatuses.find(s=>s.id==='curse');assert.ok(curse.excludedRosterInstanceIds.includes('amon'));assert.ok(!curse.excludedRosterInstanceIds.includes('bmon'));assert.deepEqual(r.state.privateEffectRecords[0].excludedRosterInstanceIds,['amon']);assert.equal(F.reason(r.state,r.patch),'');assert.deepEqual(F.reverse(r.state,r.patch).lingeringStatuses,s.lingeringStatuses);
});
