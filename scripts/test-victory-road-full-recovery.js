'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const F=require('../victory-road-full-recovery'),R=require('../victory-road-rewards'),L=require('../victory-road-ledger'),E=require('../token-control-effects');
function burden(g){
 g.state.lingeringStatuses=[{id:'curse',type:'curse-flame-orb',isCurse:true,status:'active',targetPokemonName:'Abra',applicationScope:'globalSpecies',series:'Kanto',gym:2,durationGyms:3,payload:{forcedHeldItem:'Flame Orb'}},{id:'restriction',type:'restrict',status:'active',targetPokemonName:'Abra',applicationScope:'globalSpecies',series:'Kanto',gym:2,durationGyms:3}];
 g.state.globalPokemonRules={abra:{name:'Abra',status:'Restricted',lastSeries:'Kanto',lastGym:2,durationGyms:3}};
 g.state.pokemonRecords.push({id:'released',name:'Mew',trainerId:'a',status:'Released',rosterType:'Released',releasedSeries:'Kanto',releasedGym:1,effectBuffs:[{id:'keep',type:'levelBonus',amount:3}]});return g;
}
test('Authoritative Full Recovery isolates recipients, restores exact identity, persists, retries and undoes',()=>{
 const g=burden(rewardFixture('full-recovery')),before=structuredClone(g);assert.equal(R.execute(g,'stranger',command(g),'now').ok,false);
 const r=R.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);assert.equal(R.execute(r.game,'alice',command(g),'later').duplicate,true);
 const saved=JSON.parse(JSON.stringify(r.game)),s=saved.state,own=s.pokemonRecords[0],other=s.pokemonRecords[1];
 for(const status of s.lingeringStatuses){assert.equal(E.statusAffectsPokemon(status,own,{state:s,series:s.series,gym:s.gym}),false);assert.equal(E.statusAffectsPokemon(status,other,{state:s,series:s.series,gym:s.gym}),true);assert.equal(status.status,'active');}
 assert.equal(s.pokemonRecords.find(p=>p.id==='released').status,'Active');assert.deepEqual(s.pokemonRecords.find(p=>p.id==='released').effectBuffs,before.state.pokemonRecords[2].effectBuffs);
 assert.equal(E.pokemonHasRestrictImmunity(s,own),true);assert.equal(F.eligible(s,'a'),false);assert.match(s.log[0].item,/Full Recovery/);
 const forged=structuredClone(s);forged.lingeringStatuses[1].fullRecoveryExemptPlayerIds=[];assert.ok(R.snapshotConflict(saved,forged));
 const dependent=structuredClone(saved);dependent.state.pokemonRecords[2].trainerId='b';assert.equal(R.execute(dependent,'host',command(dependent,'undo-reward'),'later').ok,false);
 const undo=R.execute(saved,'host',command(saved,'undo-reward'),'later');assert.equal(undo.ok,true,undo.reason);assert.deepEqual(undo.game.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(undo.game.state.lingeringStatuses,g.state.lingeringStatuses);assert.deepEqual(undo.game.state.globalPokemonRules,g.state.globalPokemonRules);
});
test('Existing Restricts exempt only the recipient until expiry; new restrictions and transfers remain effective',()=>{
 const g=burden(rewardFixture('full-recovery')),s=F.apply(g,g.victoryRoad.rolls[0],undefined,'now').state,p=s.pokemonRecords[0];
 s.gym=4;assert.equal(E.battleLegality(s,p,p.name,{state:s,series:s.series,gym:4}).legal,true);
 p.trainerId='b';assert.equal(E.battleLegality(s,p,p.name,{state:s,series:s.series,gym:4}).legal,false);p.trainerId='a';
 E.createInstanceRestriction(s,{selectedRosterInstanceIds:[p.id],durationGyms:2},{series:'Kanto',gym:4,makeId:()=> 'new'});assert.equal(E.battleLegality(s,p,p.name,{state:s,series:s.series,gym:4}).legal,false);
 s.lingeringStatuses.find(s=>s.id==='new').status='expired';s.globalPokemonRules.abra.lastTimestamp='new-activation';assert.equal(E.pokemonHasRestrictImmunity(s,p),false);
});
test('Restoration window uses actual Series order; Graveyard, Purge, rentals and old losses stay released',()=>{
 const s={series:'Hoenn',gym:1,seriesOrder:['Kanto','Hoenn'],graveyardSessions:[{releasedPokemonIds:['sacrificed']} ]},base={id:'good',trainerId:'a',status:'Released',releasedSeries:'Kanto',releasedGym:9};assert.equal(F.restorable(s,base,'a'),true);
 for(const change of [{releasedGym:8},{unrecoverable:true},{rental:true},{releaseReason:'Graveyard'},{id:'sacrificed'},{trainerId:'b'},{releasedGym:10},{releasedSeries:'Paldea'}])assert.equal(F.restorable(s,{...base,...change},'a'),false,JSON.stringify(change));
});
test('Devolve cleanup restores only recipient overlays and preserves unrelated records',()=>{
 const g=rewardFixture('full-recovery');for(const p of g.state.pokemonRecords)p.temporarySpeciesOverlay={sourceStatusId:'devolve',speciesName:'Ralts'};
 g.state.lingeringStatuses=[{id:'devolve',type:'curse-devolve',isCurse:true,status:'active',applicationScope:'globalSpecies',targetPokemonName:'Abra',series:'Kanto',gym:2,durationGyms:3,payload:{restorationSnapshots:g.state.pokemonRecords.map(p=>({rosterInstanceId:p.id,originalTemporarySpeciesOverlay:null}))}}];
 const before=structuredClone(g),r=F.apply(g,g.victoryRoad.rolls[0],undefined,'now');assert.equal(r.state.pokemonRecords[0].temporarySpeciesOverlay,null);assert.deepEqual(r.state.pokemonRecords[1],before.state.pokemonRecords[1]);assert.deepEqual(g,before);
});
test('No-effect recovery gives one receipt-backed free Sanctuary replacement without a reward or Token charge',()=>{
 const g=rewardFixture('full-recovery');assert.equal(F.eligible(g.state,'a'),false);const r=R.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.reason);assert.notEqual(r.game.victoryRoad.rolls[0].sliceId,'full-recovery');assert.equal(r.game.victoryRoad.rolls[0].sliceAcceptedAt,null);assert.equal(r.game.victoryRoad.grants?.length||0,0);assert.deepEqual(r.game.state.players,g.state.players);assert.equal(R.execute(r.game,'alice',command(g),'later').duplicate,true);assert.equal(r.game.victoryRoad.events.at(-1).free,true);
 assert.equal(require('../victory-road-eligibility').forRoll(g,g.victoryRoad.rolls[0])('full-recovery'),false);for(const placement of [4,5])assert.equal(require('../victory-road-runtime').slicePool('sanctuary',placement).some(s=>s.id==='full-recovery'),false);
});
test('Actual server team submission accepts recovered legacy and structured restrictions, but rejects new ones',()=>{
 for(const structured of [false,true])for(const newRestriction of [false,true]){
  let g=teamFixture();g.state.globalPokemonRules={gible:{name:'Gible',status:'Restricted',lastSeries:'Kanto',lastGym:1,durationGyms:4}};
  if(structured)g.state.lingeringStatuses=[{id:'old',type:'restrict',status:'active',applicationScope:'globalSpecies',targetPokemonName:'Gible',series:'Kanto',gym:1,durationGyms:4}];
  g.state=F.apply(g,{id:'reward',playerId:'a',sliceAcceptedAt:'yes'},undefined,'now').state;
  if(newRestriction)E.createInstanceRestriction(g.state,{selectedRosterInstanceIds:['one'],durationGyms:3},{series:'Kanto',gym:1,makeId:()=> 'new'});
  const r=require('../player-team-commands').execute(g,'alice',{command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G1',requestId:'submit',expectedVersion:1},'2026-11-25T20:00:00Z');assert.equal(r.ok,!newRestriction,r.error);
 }
});
test('Foresight cleanup excludes only owned marked Pokemon and retains saved reveal history',()=>{
 const g=rewardFixture('full-recovery');g.state.privateEffectRecords=[{id:'private',type:'private-foresight-marker',status:'active',series:'Kanto',gym:2,selectedRosterInstanceIds:['one','other'],excludedRosterInstanceIds:[],privatePayload:{submittedSets:[{old:true}]}}];
 const r=F.apply(g,g.victoryRoad.rolls[0],undefined,'now');assert.deepEqual(r.state.privateEffectRecords[0].excludedRosterInstanceIds,['one']);assert.deepEqual(r.state.privateEffectRecords[0].privatePayload,g.state.privateEffectRecords[0].privatePayload);assert.deepEqual(F.reverse(r.state,r.patch).privateEffectRecords,g.state.privateEffectRecords);
});
test('Legacy Curse annotations clear locally without removing ordinary nerfs or Purge; undo retains them',()=>{
 const g=rewardFixture('full-recovery');g.state.players[0].nerfs=['Curse: old','Other penalty'];g.state.pokemonRecords[0].nerfs=['Cursed by an old effect','Purge Curse','Unrelated'];g.state.pokemonRecords[0].ruleStatus='Cursed';
 const r=R.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.reason);assert.deepEqual(r.game.state.players[0].nerfs,['Other penalty']);assert.deepEqual(r.game.state.pokemonRecords[0].nerfs,['Purge Curse','Unrelated']);assert.equal(r.game.state.pokemonRecords[0].ruleStatus,'Normal');
 const u=R.execute(r.game,'host',command(r.game,'undo-reward'),'later');assert.equal(u.ok,true,u.reason);assert.deepEqual(u.game.state.players[0].nerfs,g.state.players[0].nerfs);
});
test('Free replacement reopens the same authoritative spin decision and preserves previous response history',()=>{
 let g=rewardFixture('full-recovery');const windows=require('../post-roll-window'),roll=g.victoryRoad.rolls[0],ref={kind:'victory-road',rollId:roll.id,stage:'slice'};
 g=windows.open(g,ref).game;g=windows.accept(g,g.postRollWindows[0].id,'a').game;
 const r=R.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.reason);const w=windows.windowFor(r.game,g.postRollWindows[0].id);assert.equal(w.window.status,'decision');assert.equal(w.value.revision,2);
 const accepted=require('../victory-road-roll-commands').execute(r.game,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:roll.id,requestId:'accept-new',expectedVersion:r.game.version},'later');assert.equal(accepted.ok,true,accepted.reason);assert.ok(accepted.game.victoryRoad.rolls[0].sliceAcceptedAt);
});
test('Legacy per-Pokemon Restrict flags are cleared only for the recipient, not new restrictions',()=>{
 const g=rewardFixture('full-recovery');g.state.pokemonRecords[0].ruleStatus='Restricted';g.state.pokemonRecords[0].nerfs=['Restricted','Other'];g.state.pokemonRecords[1].ruleStatus='Restricted';
 const r=R.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.reason);assert.equal(r.game.state.pokemonRecords[0].ruleStatus,'Normal');assert.deepEqual(r.game.state.pokemonRecords[0].nerfs,['Other']);assert.equal(r.game.state.pokemonRecords[1].ruleStatus,'Restricted');
 E.createInstanceRestriction(r.game.state,{selectedRosterInstanceIds:['one'],durationGyms:2},{series:'Kanto',gym:2,makeId:()=> 'new'});assert.equal(E.battleLegality(r.game.state,r.game.state.pokemonRecords[0],'Abra',{series:'Kanto',gym:2}).legal,false);
});
test('Personal exemption reports no immunity after the original Restrict expires',()=>{
 const g=burden(rewardFixture('full-recovery')),s=F.apply(g,g.victoryRoad.rolls[0],undefined,'now').state;s.gym=5;assert.equal(E.pokemonHasRestrictImmunity(s,s.pokemonRecords[0]),false);assert.equal(E.battleLegality(s,s.pokemonRecords[0],'Abra',{series:'Kanto',gym:5}).legal,true);
});
function rewardFixture(sliceId){
 const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',name:'A',siteUserId:'alice',inventory:[],balance:0}],pokemonRecords:[{id:'one',name:'Abra',naturalTier:'Safari',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]},{id:'other',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'}],lingeringStatuses:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};
 const values=[.8,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.65});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,sliceId);g.victoryRoad.rolls[0].sliceAcceptedAt="now";return g;
}
function command(g,command='claim',choices){return {command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId:command,...(choices?{choices}:{})};}


function teamFixture(){return {id:"team-test",version:1,members:[{userId:"host",role:"owner"}],state:{interactionEvents:[],transactions:[],log:[],lingeringStatuses:[],series:"Kanto",gym:1,players:[{id:"a",siteUserId:"alice",badgePoints:0}],pokemonRecords:[{id:"one",trainerId:"a",name:"Gible"}],phaseState:{"Kanto:G1":{currentPhase:"battle",battlePhase:{substep:"teamPreparation"}}},teambuilder:{activeBuildByPlayerId:{a:"draft"},buildsByPlayerId:{a:[{id:"draft",playerId:"a",series:"Kanto",gym:1,slots:[{pokemonRecordId:"one",moves:["Tackle"],ability:"Sand Veil",level:999,evs:{hp:999,atk:999,def:999},ivs:{atk:999},setSnapshot:{ability:"FORGED"},effectiveTierCap:"Master Elite"}]}]}}}};}
