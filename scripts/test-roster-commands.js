'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../roster-commands.js'),undo=require('../undo-commands.js');
function fixture(){return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A'}],pokemonRecords:[{id:'one',name:'Rotom-Wash',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[{id:'grant',type:'move',move:'Steam Eruption'}]}],log:[]}};}
const c={command:'release',playerId:'a',pokemonId:'one',requestId:'release',expectedVersion:1};
test('M7.3 Buyback pays the evolved tier value and enforces the cap, retry and undo',()=>{
 let g=fixture();
 g.state.players[0].balance=0;
 g.state.modifierInstances=[{id:'buyback',modifierId:'buyback-program',gymKey:'Kanto:G3',status:'active'}];
 g.state.pokemonTierOverrides={kadabra:{balanceTier:'Safari'},alakazam:{balanceTier:'Great'},haunter:{balanceTier:'Safari Elite'}};
 g.state.pokemonRecords=['Abra','Kadabra','Alakazam','Haunter'].map((name,i)=>({id:'p'+i,name,trainerId:'a',status:'Active',rosterType:'Active'}));
 const input=(id)=>({...c,command:'buyback',pokemonId:id,requestId:'buyback'+id+':'+g.version,expectedVersion:g.version});
 const unevolved=commands.execute(g,'actor',input('p0'),'now');
 assert.equal(unevolved.status,409);assert.match(unevolved.error,/evolved/);
 for(const id of ['p1','p2']){
  const request=input(id),result=commands.execute(g,'actor',request,'now');
  assert.equal(result.ok,true,result.error);g=JSON.parse(JSON.stringify(result.game));
  assert.equal(commands.execute(g,'actor',request,'later').duplicate,true);
 }
 assert.deepEqual(g.state.moneyLedger.map(row=>row.amount),[3000,1000]);
 assert.equal(g.state.pokemonRecords[1].releaseReason,'Roster release');
 assert.match(commands.execute(g,'actor',input('p3'),'now').error,/two different/);
 const d=g.undoFoundation.decisions.at(-1),reverse=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'reverse-buyback',expectedVersion:g.version},'later');
 assert.equal(reverse.ok,true,reverse.error);
 assert.equal(reverse.game.state.players[0].balance,g.state.moneyLedger[1].amount);
 assert.equal(reverse.game.state.pokemonRecords[2].status,'Active');
});
const force=(game,userId='host')=>commands.forceRelease(game,userId,'a','one','release','now');

function saleFixture(command){
  const initial=fixture(),s=initial.state,seller=s.players[0],pokemon=s.pokemonRecords[0];
  seller.balance=500;
  seller.perks=['Backup Save'];
  s.players.push({id:'b',siteUserId:'blair',name:'Blair',perks:['Vulture'],balance:2000});
  initial.members.push({userId:'blair',role:'player'});
  const modifierId=command==='buyback'?'buyback-program':'catch-release';
  s.modifierInstances=[{id:'sale',modifierId,gymKey:'Kanto:G3',status:'active'}];
  Object.assign(pokemon,{name:'Kadabra',currentSpecies:'Kadabra',rosterStatus:'active',catchReleaseOffer:{
   playerId:'a',species:'Kadabra',phase:'action',acquisitionId:'caught',modifierId:'sale',acquiredAt:'2026-01-01T00:00:00Z'}});
  s.pokemonTierOverrides={kadabra:{balanceTier:'Safari'}};
  return initial;
}
for(const first of ['professor','vulture'])test('a $2,000 Buyback pays once when '+first+' has first claim in standings order',()=>{
 const initial=saleFixture('buyback'),s=initial.state;
 s.players[0].balance=0;s.pokemonTierOverrides.kadabra.balanceTier='Poke';
 s.players.push({id:'c',siteUserId:'casey',trainerClass:'Professor',balance:0,inventory:[]});
 initial.members.push({userId:'casey',role:'player'});
 const order=first==='professor'?['a','c','b']:['a','b','c'];
 s.gymResults=[{series:'Kanto',gym:2,placements:order.map((playerId,index)=>({playerId,rank:index+1}))}];
 const input={...c,command:'buyback'},result=commands.execute(initial,'actor',input,'2026-01-01T00:00:01Z');assert.ok(result.ok,result.error);
 let game=result.game;
 const event=game.state.interactionEvents[0],resolve=(user,playerId,command,pokemonId)=>require('../perk-vulture').execute(game,user,
   {activityId:event.id,playerId,command,pokemonId,requestId:command,expectedVersion:game.version},'later');
 assert.deepEqual(event.payload.owners,[...order.slice(1),'a']);
 const claim=first==='professor'?resolve('casey','c','professor','one'):resolve('blair','b','claim','one');
 assert.ok(claim.ok,claim.error);game=claim.game;
 if(first==='professor'){
  const accept=resolve('actor','a','allow-professor');assert.ok(accept.ok,accept.error);game=accept.game;
  assert.equal(resolve('blair','b','claim','one').status,409);
 }else assert.equal(resolve('casey','c','professor','one').status,409);
 assert.equal(game.state.players[0].balance,2000);
 assert.equal(game.state.players[1].balance,first==='professor'?2000:0);
 assert.equal(game.state.pokemonRecords[0].trainerId,order[1]);
 assert.equal(game.state.moneyLedger.filter(row=>row.sourceType==='modifier-buyback').length,1);
 assert.ok(commands.execute(game,'actor',input,'again').duplicate);
});
for(const command of ['buyback','catch-release'])test(command+' pays nothing and opens no recovery if the release is illegal',()=>{
 const game=saleFixture(command);
 game.state.players[1].trainerClass='Professor';
 game.state.modifierInstances[0].status='expired';
 const before=structuredClone(game),result=commands.execute(game,'actor',{...c,command},'2026-01-01T00:00:01Z');
 assert.equal(result.ok,false);assert.deepEqual(game,before);
 assert.equal(game.state.interactionEvents?.length||0,0);
 assert.equal(game.state.moneyLedger?.length||0,0);
});
for(const command of ['buyback','catch-release'])for(const answer of ['claim','pass']){
 test(command+' pays the seller once and offers Vulture with ordered undo after '+answer,()=>{
  const initial=saleFixture(command),s=initial.state;
  const sell={...c,command},sale=commands.execute(initial,'actor',sell,'2026-01-01T00:00:01Z');
  assert.ok(sale.ok,sale.error);
  const game=JSON.parse(JSON.stringify(sale.game)),source=game.undoFoundation.decisions.at(-1);
  assert.equal(commands.execute(game,'actor',sell,'later').duplicate,true);
  assert.equal(game.state.players[0].balance,1500);
  const event=game.state.interactionEvents.find(e=>e.sourceType==='vulture-choice');
  assert.deepEqual(event.payload.releasedIds,['one']);assert.equal(event.payload.releaseId,source.id);
  const priority=require('../referee-priority'),window={id:event.id,actorPlayerId:'a',series:s.series,gym:s.gym,eligiblePlayerIds:['a','b'],payload:{}};
  assert.deepEqual(event.payload.owners,priority.ensureInteractionPromptPriority(window,priority.currentInteractionPromptStep(window),s).priorityOrderPlayerIds);
  const reaction={command:answer,playerId:'b',activityId:event.id,requestId:'vulture',expectedVersion:game.version,
   ...(answer==='claim'?{pokemonId:'one'}:{})};
  const vulture=require('../perk-vulture');
  const archive={command:'archive',playerId:'a',activityId:event.id,requestId:'archive',pokemonId:'one',expectedVersion:game.version};
  assert.equal(vulture.execute(game,'actor',archive,'early').status,409);
  assert.equal(vulture.execute(game,'actor',reaction,'now').status,403);
  const result=vulture.execute(game,'blair',reaction,'now');assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game));assert.equal(vulture.execute(saved,'blair',reaction,'later').duplicate,true);
  assert.equal(saved.state.players[0].balance,1500);assert.equal(saved.state.players[1].balance,answer==='claim'?0:2000);
  assert.equal(saved.state.pokemonRecords[0].trainerId,answer==='claim'?'b':'a');
  assert.ok(!(saved.state.effectOperations||[]).some(op=>op.operationType==='backupSave'));
  const correct=(g,id)=>undo.execute(g,'host',{command:'undo',decisionId:id,requestId:'undo-'+id,expectedVersion:g.version},'later');
  if(answer==='pass'){
   assert.equal(saved.state.interactionEvents[0].payload.playerId,'a');
   archive.expectedVersion=saved.version;
   assert.equal(vulture.execute(saved,'actor',{...archive,command:'pass',pokemonId:undefined},'skip').ok,true);
   const moved=vulture.execute(saved,'actor',archive,'archive');assert.ok(moved.ok,moved.error);
   const after=JSON.parse(JSON.stringify(moved.game));
   assert.equal(vulture.execute(after,'actor',archive,'again').duplicate,true);
   assert.equal(after.state.pokemonRecords[0].legacyPool,'inactive');assert.equal(after.state.pokemonRecords[0].releasedByEffectId,undefined);
   assert.deepEqual(after.state.players.map(p=>p.balance),[1500,2000]);
   assert.equal(after.state.effectOperations.filter(op=>op.operationType==='backupSave').length,1);
   assert.equal(correct(after,source.id).ok,false);
   const reset=correct(after,after.undoFoundation.decisions.at(-1).id);assert.ok(reset.ok,reset.error);
   assert.deepEqual(reset.game.state.interactionEvents,saved.state.interactionEvents);
   assert.deepEqual(reset.game.state.pokemonRecords,saved.state.pokemonRecords);
  }else assert.equal(saved.state.interactionEvents[0].status,'resolved');
  assert.equal(correct(saved,source.id).ok,false);
  const reopened=correct(saved,saved.undoFoundation.decisions.at(-1).id);assert.ok(reopened.ok,reopened.error);
  const reverted=correct(reopened.game,source.id);assert.ok(reverted.ok,reverted.error);
  assert.deepEqual(reverted.game.state.pokemonRecords,initial.state.pokemonRecords);
  assert.deepEqual(reverted.game.state.players.map(p=>p.balance),[500,2000]);
  assert.ok(!reverted.game.state.interactionEvents.some(e=>e.id===event.id));
  assert.ok(!reverted.game.activity.some(e=>e.id===event.id));
 });
}

for(const command of ['buyback','catch-release'])for(const answer of ['allow-professor','pay-professor']){
 test(command+' pays before Professor and supports reload, retry and ordered undo after '+answer,()=>{
  const initial=saleFixture(command);
  initial.state.players[0].balance=0;
  Object.assign(initial.state.players[1],{perks:[],balance:0,trainerClass:'Professor',trainerClassInstanceId:'prof'});
  const sale=commands.execute(initial,'actor',{...c,command},'2026-01-01T00:00:01Z');
  assert.ok(sale.ok,sale.error);
  let game=JSON.parse(JSON.stringify(sale.game));
  const activityId=game.state.interactionEvents[0].id,source=game.undoFoundation.decisions.at(-1).id;
  const choose=(command,playerId,pokemonId)=>{
   const user=playerId==='a'?'actor':'blair',input={activityId,requestId:command,expectedVersion:game.version,command,playerId,pokemonId};
   const resolver=require('../perk-vulture'),result=resolver.execute(game,user,input,'now');
   assert.ok(result.ok,result.error);game=JSON.parse(JSON.stringify(result.game));
   assert.equal(resolver.execute(game,user,input,'retry').duplicate,true);
  };
  assert.equal(game.state.interactionEvents[0].payload.playerId,'b');
  choose('professor','b','one');
  assert.deepEqual(game.state.interactionEvents[0].payload.professorClaim,{professorId:'b',ownerId:'a',pokemonId:'one'});
  assert.deepEqual(game.state.players.map(p=>p.balance),[1000,0]);
  choose(answer,'a');
  if(answer==='pay-professor'){
   assert.deepEqual(game.state.players.map(p=>p.balance),[0,1000]);
   assert.equal(game.state.moneyLedger.filter(r=>r.sourceType==='professor-release-payment').length,2);
   assert.equal(game.state.interactionEvents[0].payload.playerId,'a');
   choose('archive','a','one');
   assert.equal(game.state.pokemonRecords[0].legacyPool,'inactive');
  }else{
   assert.deepEqual(game.state.players.map(p=>p.balance),[1000,0]);
   assert.equal(game.state.pokemonRecords[0].trainerId,'b');
   assert.ok(game.state.effectOperations.some(r=>r.operationType==='sentToProfessor'&&r.targetObjectId==='one'));
  }
  assert.equal(game.state.interactionEvents[0].status,'resolved');
  assert.equal(game.state.moneyLedger.filter(r=>r.sourceType!=='professor-release-payment').length,1);
  const correct=id=>undo.execute(game,'host',{command:'undo',decisionId:id,requestId:'undo-'+id,expectedVersion:game.version},'later');
  assert.equal(correct(source).ok,false);
  for(const d of [...game.undoFoundation.decisions].reverse()){
   const result=correct(d.id);assert.ok(result.ok,result.error);game=JSON.parse(JSON.stringify(result.game));
  }
  assert.deepEqual(game.state.pokemonRecords,initial.state.pokemonRecords);
  assert.deepEqual(game.state.players.map(p=>p.balance),[0,0]);assert.equal(game.state.moneyLedger.length,0);
 });
}

test('first browser save of a sparse room preserves host undo and a real phase transition blocks it',()=>{
 const initial=fixture();delete initial.state.phaseState;
 const done=force(initial).game,d=done.undoFoundation.decisions.at(-1);
 const phase={currentPhase:'action',phaseHistory:[{phase:'action',completedAt:null}]};
 done.state.phaseState={'Kanto:G3':phase};
 done.state.pokemonRecords[0].baseSpecies='Rotom-Wash';
 const input={command:'undo',decisionId:d.id,requestId:'legacy-undo',expectedVersion:done.version};
 const changed=structuredClone(done);changed.state.phaseState['Kanto:G3'].currentPhase='battle';
 assert.equal(undo.execute(changed,'host',input,'later').ok,false);
 const altered=structuredClone(done);altered.state.pokemonRecords[0].effectBuffs=[];
 assert.equal(undo.execute(altered,'host',input,'later').ok,false);
 const reversed=undo.execute(done,'host',input,'later');assert.ok(reversed.ok,reversed.error);
 assert.equal(reversed.game.state.pokemonRecords[0].baseSpecies,'Rotom-Wash');
 assert.equal(reversed.game.state.pokemonRecords[0].status,'Active');
});

test('Host forced release persists exact development, release eligibility metadata, roster sync and host undo',()=>{
 let g=fixture(),r=force(g);assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));assert.equal(g.state.pokemonRecords[0].status,'Released');assert.equal(g.state.pokemonRecords[0].releasedGym,3);assert.equal(g.state.pokemonRecords[0].effectBuffs[0].move,'Steam Eruption');assert.deepEqual(g.state.players[0].pokemonIds,[]);assert.equal(force(g).duplicate,true);
 const d=g.undoFoundation.decisions.at(-1),u={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:g.version};assert.equal(undo.execute(g,'actor',u,'later').status,403);r=undo.execute(g,'host',u,'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords[0].status,'Active');assert.deepEqual(r.game.state.players[0].pokemonIds,['one']);assert.equal(r.game.state.pokemonLog.length,0);
});
test('Host release rejects the retired command, impersonation, facilities, rentals and team references atomically',()=>{
 const g=fixture();
 assert.equal(commands.execute(g,'actor',c,'now').ok,false);
 assert.equal(commands.execute(g,'host',c,'now').ok,false);
 assert.equal(commands.execute(g,'actor',{...c,command:'force-release'},'now').ok,false);
 assert.equal(force(g,'actor').status,403);
 for(const change of [s=>s.pokemonRecords[0].rental=true,s=>s.pokemonRecords[0].breederStatus={status:'active'},s=>s.teambuilder={slots:[{pokemonRecordId:'one'}]},s=>s.battleTeams={'Kanto:G3':{a:{lockedSlots:[{pokemonRecordId:'one'}]}}}]){const x=structuredClone(g);change(x.state);assert.equal(force(x).status,409);assert.equal(x.state.pokemonRecords[0].status,'Active');}
});

test('Historical teams do not prevent roster release',()=>{const g=fixture();g.state.battleTeams={'Kanto:G2':{a:{lockedSlots:[{pokemonRecordId:'one'}]}}};g.state.teambuilder={buildsByPlayerId:{a:[{series:'Kanto',gym:2,slots:[{pokemonRecordId:'one'}]}]}};assert.equal(force(g).ok,true);});

test('Shared snapshots cannot fabricate, erase, duplicate, transfer or reverse a roster release',()=>{
 const original=fixture(),g=force(original).game;
 assert.equal(commands.snapshotConflict(g,structuredClone(g.state)),'');
 assert.ok(commands.snapshotConflict(original,g.state));
 const forged=structuredClone(g.state);delete forged.pokemonRecords[0].releaseReason;
 assert.ok(commands.snapshotConflict(original,forged));
 for(const change of [s=>s.pokemonRecords=[],s=>s.pokemonRecords.push(structuredClone(s.pokemonRecords[0])),s=>s.pokemonRecords[0].trainerId='rival',s=>s.pokemonRecords[0].status='Active',s=>s.pokemonRecords[0].rosterType='Active',s=>s.pokemonRecords[0].releaseReason='',s=>s.pokemonRecords[0].releasedGym=4]){
  const incoming=structuredClone(g.state);change(incoming);assert.ok(commands.snapshotConflict(g,incoming));
 }
 const d=g.undoFoundation.decisions.at(-1),restored=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'restore',expectedVersion:g.version},'later');
 assert.equal(restored.ok,true,restored.error);assert.equal(commands.snapshotConflict(restored.game,structuredClone(restored.game.state)),'');
 const other=fixture();other.state.pokemonRecords[0].name='Pikachu';assert.match(commands.snapshotConflict(original,other.state),/species changes/);
});

function evolutionFixture(){const g=fixture();Object.assign(g.state.pokemonRecords[0],{name:'Bulbasaur',currentSpecies:'Bulbasaur',acquisitionTier:'LC',nickname:'Buddy'});return g;}
const evolution={command:'evolve',playerId:'a',pokemonId:'one',targetSpecies:'Ivysaur',requestId:'evolve',expectedVersion:1};
test('Evolution preserves development and identity, survives serialization and supports host undo',()=>{
 const g=evolutionFixture();
 Object.assign(g.state.pokemonRecords[0],{chosenSpriteKey:'bulbasaur',spriteUrl:'old-art'});
 const before=structuredClone(g);let r=commands.execute(g,'actor',evolution,'now');assert.equal(r.ok,true,r.error);
 assert.equal(r.game.state.pokemonRecords[0].chosenSpriteKey,'');
 assert.equal(r.game.state.pokemonRecords[0].spriteUrl,'');
 const saved=JSON.parse(JSON.stringify(r.game)),p=saved.state.pokemonRecords[0];assert.equal(p.name,'Ivysaur');assert.equal(p.id,'one');assert.equal(p.nickname,'Buddy');assert.equal(p.acquisitionTier,'LC');assert.deepEqual(p.effectBuffs,g.state.pokemonRecords[0].effectBuffs);assert.deepEqual(g,before);
 assert.equal(commands.execute(saved,'actor',evolution,'later').duplicate,true);
 const d=saved.undoFoundation.decisions.at(-1);r=undo.execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'reverse',expectedVersion:saved.version},'later');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.pokemonRecords[0],before.state.pokemonRecords[0]);
});
test('Evolution rejects unrelated species, skipped stages, wrong accounts and current commitments',()=>{
 for(const targetSpecies of ['Mewtwo','Venusaur','Bulbasaur','custom-mon'])assert.equal(commands.execute(evolutionFixture(),'actor',{...evolution,targetSpecies},'now').ok,false);
 assert.equal(commands.execute(evolutionFixture(),'host',evolution,'now').status,403);
 for(const change of [s=>s.pokemonRecords[0].teamLocked=true,s=>s.pokemonRecords[0].rental=true,s=>s.teambuilder={slots:[{pokemonRecordId:'one'}]},s=>Object.assign(s.pokemonRecords[0],{seriesEvolutionLockSpeciesId:'6',seriesEvolutionLockSpeciesName:'Charizard',seriesEvolutionLockSeriesId:'Kanto',seriesStartSpecies:'Charmander'})]){const g=evolutionFixture();change(g.state);const before=structuredClone(g);assert.equal(commands.execute(g,'actor',evolution,'now').ok,false);assert.deepEqual(g,before);}
});

test('Evolution honors a valid branch lock and undo refuses later team dependencies',()=>{
 const g=evolutionFixture();Object.assign(g.state.pokemonRecords[0],{seriesEvolutionLockSpeciesId:'3',seriesEvolutionLockSpeciesName:'Venusaur',seriesEvolutionLockSeriesId:'Kanto',seriesStartSpecies:'Bulbasaur'});
 const r=commands.execute(g,'actor',evolution,'now');assert.equal(r.ok,true,r.error);
 const d=r.game.undoFoundation.decisions.at(-1);r.game.state.teambuilder={slots:[{pokemonRecordId:'one'}]};
 const u=undo.execute(r.game,'host',{command:'undo',decisionId:d.id,requestId:'blocked',expectedVersion:r.game.version},'later');assert.equal(u.ok,false);assert.equal(r.game.state.pokemonRecords[0].currentSpecies,'Ivysaur');
 assert.equal(commands.execute(g,'actor',{...evolution,expectedVersion:0},'now').status,409);
 const duplicated=evolutionFixture();duplicated.state.pokemonRecords.push(structuredClone(duplicated.state.pokemonRecords[0]));assert.equal(commands.execute(duplicated,'actor',evolution,'now').ok,false);
});

test('Committed species snapshot guard allows normalization, cosmetics and temporary overlays',()=>{
 const g=evolutionFixture(),incoming=structuredClone(g.state);incoming.pokemonRecords[0].nickname='New nickname';incoming.pokemonRecords[0].temporarySpeciesOverlay={status:'active',speciesName:'Bulbasaur'};
 assert.equal(commands.snapshotConflict(g,incoming),'');
 delete incoming.pokemonRecords[0].currentSpecies;assert.equal(commands.snapshotConflict(g,incoming),'');
 incoming.pokemonRecords[0].name='Mewtwo';assert.match(commands.snapshotConflict(g,incoming),/species changes/);
 const evolved=commands.execute(g,'actor',evolution,'now').game;assert.equal(commands.snapshotConflict(evolved,structuredClone(evolved.state)),'');
});

test('Linked snapshots cannot delete or replace existing identities, including all-roster replacement',()=>{
 const g=evolutionFixture();for(const change of [s=>s.pokemonRecords=[],s=>s.pokemonRecords[0].id='replacement',s=>{s.pokemonRecords[0].id='replacement';s.pokemonRecords[0].name='Mewtwo';s.pokemonRecords[0].currentSpecies='Mewtwo';}]){
  const incoming=structuredClone(g.state);change(incoming);assert.match(commands.snapshotConflict(g,incoming),/Removing Pokémon|Adding Pokémon/);
 }
 assert.equal(commands.snapshotConflict({state:null},g.state),'','initial setup remains available');
 const local=structuredClone(g);local.members=[];delete local.state.players[0].siteUserId;
 assert.equal(commands.snapshotConflict(local,{...local.state,pokemonRecords:[]}),'','unlinked demo remains separate');
});

test('Host roster correction is explicit, replay safe and reversible; ordinary additions are rejected',()=>{
 const g=fixture(),c={command:'repair-add',playerId:'a',species:'Bulbasaur',reason:'Restore missing starting Pokémon',requestId:'repair',expectedVersion:1};
 assert.equal(commands.execute(g,'actor',c,'now').status,403);
 assert.equal(commands.execute(g,'host',{...c,reason:''},'now').status,400);
 const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,true,r.error);
 assert.equal(commands.execute(r.game,'host',c,'later').duplicate,true);
 assert.match(commands.snapshotConflict(g,r.game.state),/Adding Pokémon/);
 assert.equal(commands.snapshotConflict(r.game,structuredClone(r.game.state)),'');
 const d=r.game.undoFoundation.decisions.at(-1),u=undo.execute(r.game,'host',{command:'undo',decisionId:d.id,requestId:'undo-repair',expectedVersion:r.game.version},'later');
 assert.equal(u.ok,true,u.error);assert.deepEqual(u.game.state.pokemonRecords,g.state.pokemonRecords);
});

for(const command of ['buyback','catch-release'])for(const choice of ['claim','pass']){
 test(command+' waits for the Breeder then supports '+choice+', reload, retry and two host undos',()=>{
  const game=saleFixture(command);
  game.state.players[1].trainerClass='Breeder';
  const started=commands.execute(game,'actor',{...c,command},'now');
  assert.ok(started.ok,started.error);
  const pending=JSON.parse(JSON.stringify(started.game)),event=pending.state.interactionEvents[0];
  assert.equal(event.sourceType,'rescue-shelter-choice');
  assert.equal(pending.state.players[0].balance,500);
  assert.equal(pending.state.pokemonRecords[0].status,'Active');
  const input={command:'shelter-response',choice,activityId:event.id,playerId:'b',expectedVersion:pending.version,requestId:'respond'};
  assert.equal(commands.execute(pending,'actor',input,'later').status,403);
  const result=commands.execute(pending,'blair',input,'later');
  assert.ok(result.ok,result.error);
  const resolved=JSON.parse(JSON.stringify(result.game)),rescued=choice==='claim';
  assert.equal(resolved.state.pokemonRecords[0].rosterType,rescued?'Daycare':'Released');
  assert.equal(resolved.state.players[0].balance,rescued?500:1500);
  assert.equal(resolved.state.interactionEvents.some(e=>e.sourceType==='vulture-choice'),!rescued);
  assert.ok(commands.execute(resolved,'blair',input,'retry').duplicate);
  function back(g){
   const decision=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);
   const r=undo.execute(g,'host',{command:'undo',decisionId:decision.id,requestId:'undo-'+decision.id,expectedVersion:g.version},'after');
   assert.ok(r.ok,r.error);return r.game;
  }
  const restored=back(resolved);
  assert.equal(restored.state.players[0].balance,500);
  assert.equal(restored.state.pokemonRecords[0].trainerId,'a');
  assert.deepEqual(restored.state.interactionEvents,[event]);
  assert.deepEqual(back(restored).state.interactionEvents,[]);
 });
}

for(const choice of ['protect','allow'])test('secondary Ace Trainer can '+choice+' a Shelter interception and undo restores Presence',()=>{
 const game=saleFixture('buyback'),state=game.state;
 state.players[1].trainerClass='Breeder';
 const ace=require('./double-major-test-fixture')(state,'a','Ace Trainer');
 Object.assign(ace,{presenceGymKey:'Kanto:G3',presence:2});
 const first=commands.execute(game,'actor',{...c,command:'buyback'},'open');
 assert.ok(first.ok,first.error);
 function respond(g,user,playerId,answer){
  const r=commands.execute(g,user,{command:'shelter-response',playerId,activityId:g.state.interactionEvents[0].id,choice:answer,requestId:answer,expectedVersion:g.version},'later');
  assert.ok(r.ok,r.error);return JSON.parse(JSON.stringify(r.game));
 }
 const offered=respond(first.game,'blair','b','claim');
 assert.equal(offered.state.interactionEvents[0].payload.playerId,'a');
 const resolved=respond(offered,'actor','a',choice);
 assert.equal(resolved.state.doubleMajor.byPlayerId.a.presence,choice==='protect'?1:2);
 assert.equal(resolved.state.pokemonRecords[0].rosterType,choice==='protect'?'Released':'Daycare');
 const r=undo.execute(resolved,'host',{command:'undo',decisionId:resolved.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:resolved.version},'undo');
 assert.ok(r.ok,r.error);assert.equal(r.game.state.doubleMajor.byPlayerId.a.presence,2);
 assert.equal(r.game.state.pokemonRecords[0].trainerId,'a');assert.equal(r.game.state.players[0].balance,500);
 assert.deepEqual(r.game.state.interactionEvents,offered.state.interactionEvents);
});

test('Substitute blocks the rescue, releases the declared Pokémon, and returns on host undo',()=>{
 const game=saleFixture('buyback');
 game.state.players[1].trainerClass='Breeder';
 const substitute={id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'one',series:'Kanto',gym:3,payload:{blocksNextAffectingEffect:true}};
 game.state.lingeringStatuses=[substitute];
 const first=commands.execute(game,'actor',{...c,command:'buyback'},'open').game;
 const r=commands.execute(first,'blair',{command:'shelter-response',playerId:'b',activityId:first.state.interactionEvents[0].id,choice:'claim',requestId:'claim',expectedVersion:first.version},'later');
 assert.ok(r.ok,r.error);
 assert.equal(r.game.state.pokemonRecords[0].status,'Released');
 assert.equal(require('../class-rescue-shelter').available(r.game.state,'b'),true);
 assert.notEqual(r.game.state.lingeringStatuses[0].status,'active');
 const u=undo.execute(r.game,'host',{command:'undo',decisionId:r.game.undoFoundation.decisions.at(-1).id,expectedVersion:r.game.version,requestId:'undo'},'undo');
 assert.ok(u.ok,u.error);assert.deepEqual(u.game.state.lingeringStatuses,[substitute]);assert.equal(u.game.state.pokemonRecords[0].status,'Active');
});

test('multiple Breeders get the saved priority order and undo reopens the previous responder',()=>{
 const g=saleFixture('buyback'),s=g.state;
 s.players[1].trainerClass='Breeder';s.players.push({id:'c',siteUserId:'casey',name:'Casey',trainerClass:'Breeder'});
 g.members.push({role:'player',userId:'casey'});
 s.gymResults=[{series:'Kanto',gym:2,placements:['a','c','b'].map((playerId,i)=>({playerId,rank:i+1}))}];
 const first=commands.execute(g,'actor',{...c,command:'buyback'},'open').game;
 const event=first.state.interactionEvents[0];
 assert.equal(event.payload.playerId,'c');
 const request={command:'shelter-response',activityId:event.id,playerId:'c',choice:'pass',requestId:'ordered',expectedVersion:first.version};
 const wrong=commands.execute(first,'blair',{...request,playerId:'b'},'early');assert.equal(wrong.status,409);
 const next=commands.execute(first,'casey',request,'pass').game;
 assert.equal(next.state.interactionEvents[0].payload.playerId,'b');assert.equal(next.state.players[0].balance,500);
 const u=undo.execute(next,'host',{command:'undo',requestId:'undo',decisionId:next.undoFoundation.decisions.at(-1).id,expectedVersion:next.version},'undo');
 assert.ok(u.ok,u.error);assert.deepEqual(u.game.state.interactionEvents,[event]);
});
