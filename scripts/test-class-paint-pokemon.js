'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const paint=require('../class-paint-pokemon'),teams=require('../server-team-rules');
const roster=require('../team-rule-context'),life=require('../referee-lifecycle');
const now='2026-12-14T10:00:00Z';
function prepare(){
  const game=require('./class-elemental-fixture')('Painter'),s=game.state;
  s.players.push({id:'rival',inventory:[]});
  const source={id:'original',name:'Rotom',currentSpecies:'Rotom-Wash',trainerId:'rival',status:'Active',rosterType:'Active',
    item:'Leftovers',classLease:{className:'Painter'},kills:19,
    effectBuffs:[{id:'level',type:'levelBonus',amount:3},{id:'ev',type:'evCapBonus',amount:50,totalOnly:true},
      {id:'move',type:'moveGrant',moveNames:['Steam Eruption']},{id:'ability',type:'abilityGrant',abilityName:'Regenerator'},
      {id:'gone',type:'levelBonus',amount:9,status:'expired'}]};
  s.pokemonRecords.push(source);
  const args={playerId:'a',targetPlayerId:'rival',pokemonId:'original',sourceId:'paint-action',classInstanceId:'primary'};
  const before=structuredClone(s),copy=paint.snapshot(s,args,now);
  assert.deepEqual(s,before);
  s.pokemonRecords.push(copy);roster.syncOwnershipLists(s,'a');
  return {game,s,copy,source,args};
}
test('Painted form and development are independent and usable through server Team Lock',()=>{
  const {s,copy,source}=prepare();
  assert.equal(copy.name,'Rotom-Wash');assert.equal(copy.kills,0);assert.equal(copy.classLease,undefined);assert.equal(copy.item,undefined);
  source.effectBuffs.length=0;source.currentSpecies='Rotom';
  assert.deepEqual(copy.effectBuffs.map(b=>b.type),['levelBonus','evCapBonus','moveGrant','abilityGrant']);
  assert.equal(copy.effectBuffs[1].totalOnly,true);
  s.players[0].badgePoints=30;
  const result=teams.buildLockedTeam(s,'a',{slots:[{pokemonRecordId:copy.id,moves:['Steam Eruption'],ability:'Regenerator',assignedBadgePoints:12}]},now);
  assert.ok(result.ok,result.error);const slot=result.team.lockedSlots.find(row=>row.pokemonRecordId===copy.id);
  assert.equal(slot.setSnapshot.level,103);assert.equal(slot.setSnapshot.ability,'Regenerator');
});
test('Painted Pokémon retire at Gym End once, while the original and locked battle history survive reload and replay',()=>{
  const {game,s,copy,source}=prepare();
  const changed=structuredClone(s);delete changed.pokemonRecords.find(p=>p.id===copy.id).paintedCopy;
  assert.match(require('../rebrand-save-guard').snapshotConflict(game,changed),/Painted Pokémon/);
  assert.throws(()=>require('../roster-commands').releaseTarget(game,'a',copy.id),/Painted/);
  assert.equal(require('../legacy-roster').pool(copy),'unavailable');
  const options=require('../temporary-action-options');
  for(const rows of [options.fusionPokemon(s,'a'),options.estatePokemon(s,'a'),options.swapOptions(s,'a',true)])
    assert.ok(!rows.some(row=>row.id===copy.id));
  assert.equal(require('../victory-road-inheritance').candidates(s,'a').find(row=>row.pokemonId===copy.id).donorEligible,false);
  const history={lockedSlots:[{pokemonRecordId:copy.id,setSnapshot:{level:103}}]};
  s.battleTeams={'Kanto:G3':{a:structuredClone(history)}};
  s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping'};
  life.settle(s,now);assert.equal(copy.status,'Active');
  s.phaseState['Kanto:G3'].flowState='endGym';
  const before=JSON.parse(JSON.stringify(s)),patch=life.settle(s,now);
  assert.equal(copy.status,'Removed');assert.ok(!s.players[0].pokemonIds.includes(copy.id));
  assert.equal(source.status,'Active');assert.deepEqual(s.battleTeams['Kanto:G3'].a,history);
  assert.equal(life.merge(before,patch),true);assert.deepEqual(before,s);
  assert.equal(life.hasChanges(life.settle(s,now)),false);
});

test('A Painted Pokémon cannot be stolen or committed to a Musical Chairs transfer',()=>{
  const {s,copy,source}=prepare(),effects=require('../token-control-effects');
  const before=structuredClone(s);
  const outcome=effects.resolveStealPokemon(s,{actorPlayerId:'rival',targetPokemonId:copy.id,effectTags:['steal']});
  assert.equal(outcome.refundRequired,true);assert.match(outcome.reason,/Painted/);assert.deepEqual(s,before);
  const chairs=require('../victory-road-chairs');
  assert.ok(!chairs.candidates(s).some(row=>row.pokemonId===copy.id));
  assert.throws(()=>chairs.choices(s,[{pokemonId:copy.id},{pokemonId:source.id}]),/available/);
  for(const api of ['victory-road-takeover','victory-road-end-road','victory-road-waiver']){
    const options=require('../'+api).candidates(s,'rival');
    assert.ok(!options.some(row=>row.pokemonId===copy.id),api);
    assert.ok(options.some(row=>row.pokemonId==='mon0'),api);
  }
});

test('A Painted Substitute is consumed independently of its original attachment',()=>{
  const {s,args,source}=prepare(),effects=require('../token-control-effects');
  s.players.find(p=>p.id==='rival').inventory.push({id:'ball',type:'TOKEN',name:'Immunity'});
  const ctx=teams.ruleOptions(s);
  assert.equal(effects.resolveSubstitutePlacement(s,{targetPokemonId:source.id,sourceEffectId:'original-sub'},ctx).result,'resolved');
  const pair=paint.preparePair(s,{...args,sourceId:'protected-paint',inventoryId:'ball',copyId:'new-token'},now);
  assert.equal(pair.statuses.length,1);s.pokemonRecords.push(pair.pokemon);s.lingeringStatuses.push(...pair.statuses);
  const hit=()=>effects.interceptEffectWithSubstitute(s,{effectType:'restrict',targetPokemonId:pair.pokemon.id,applicationScope:'rosterInstance'},ctx);
  hit();assert.equal(pair.statuses[0].status,'consumed');const after=structuredClone(s.lingeringStatuses);
  hit();assert.deepEqual(s.lingeringStatuses,after);
  assert.equal(s.lingeringStatuses.find(row=>row.targetPokemonId===source.id).status,'active');
});

test('Paint prepares both copies together and binds a direct Graveyard rite only to the new Pokémon',()=>{
  const {s,args,source}=prepare();
  const other=s.players.find(p=>p.id==='rival');
  other.inventory.push({id:'immunity',name:'Immunity',type:'TOKEN'});
  const choice={...args,sourceId:'another-paint',copyId:'copy-token',inventoryId:'immunity'};
  const rite={id:'burial',type:'graveyard-item-burial',sourceType:'graveyard',targetPlayerId:other.id,targetPokemonId:source.id,
    applicationScope:'selectedRosterInstances',affectedRosterInstanceIds:[source.id],payload:{cannotHoldItem:true},status:'active',duration:'permanent'};
  s.lingeringStatuses.push(rite,{...rite,id:'species-rule',applicationScope:'globalSpecies',targetPokemonName:source.name});
  const before=structuredClone(s),pair=paint.preparePair(s,choice,now);
  assert.deepEqual(s,before);
  assert.equal(pair.statuses.length,1);
  s.pokemonRecords.push(pair.pokemon);s.lingeringStatuses.push(...pair.statuses);
  rite.status='removed';
  const rules=teams.createValidationContext(s).teambuilderRuleContextForPokemon(pair.pokemon);
  assert.equal(rules.cannotHoldItem,true);
  s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'endGym'};
  life.settle(s,now);assert.equal(pair.statuses[0].status,'expired');
  assert.equal(rite.status,'removed');
});
test('Paint command enforces ownership, turn, budget, Safeguard, once per Gym and grouped reversal',()=>{
 const cmd=require('../temporary-action-commands'),undo=require('../undo-commands'),timing=require('../provisional-declaration-runtime');
 const g=require('./class-elemental-fixture')('Painter'),s=g.state;
 s.players.push({id:'b',inventory:[{id:'owned',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'}]});
 s.pokemonRecords.push({id:'rival',name:'Pikachu',trainerId:'b',status:'Active',rosterType:'Active'});
 s.phaseState['Kanto:G3']={currentPhase:'action'};s.currentPhase='action';
 const gym=timing.actionGymState(s,{create:true});gym.turnOrderPlayerIds=['a'];
 const c={command:'paint',playerId:'a',targetPlayerId:'b',pokemonId:'rival',inventoryId:'owned',expectedVersion:g.version,requestId:'paint'};
 for(const change of [x=>timing.actionGymState(x).turnOrderPlayerIds=['b','a'],x=>timing.actionGymState(x).playerVisits.a=[{id:'used',actionCost:3}],
   x=>x.lingeringStatuses.push({id:'ward',type:'safeguard',targetPlayerId:'b',status:'active',series:'Kanto',gym:3}),x=>x.pokemonRecords.pop()]){
   const copy=structuredClone(g);change(copy.state);const before=structuredClone(copy);
   assert.equal(cmd.execute(copy,'alice',c,now).ok,false);assert.deepEqual(copy,before);
 }
 assert.equal(cmd.execute(g,'host',c,now).status,403);
 const used=cmd.execute(g,'alice',c,now);assert.ok(used.ok,used.error);
 const reload=JSON.parse(JSON.stringify(used.game)),d=reload.undoFoundation.decisions.at(-1);
 assert.equal(cmd.execute(reload,'alice',c,now).duplicate,true);
 assert.equal(cmd.execute(reload,'alice',{...c,requestId:'twice',expectedVersion:reload.version},now).ok,false);
 const revision={command:'undo-action',decisionId:d.id,requestId:'undo',expectedVersion:reload.version};
 const dependent=structuredClone(reload);dependent.state.players[0].inventory.pop();
 assert.equal(undo.execute(dependent,'host',revision,now).ok,false);
 assert.equal(undo.execute(reload,'alice',revision,now).status,403);
 const restored=undo.execute(reload,'host',revision,now);assert.ok(restored.ok,restored.error);
 assert.deepEqual(restored.game.state.pokemonRecords,s.pokemonRecords);
 assert.equal(restored.game.state.players[0].inventory.length,0);
 assert.equal(timing.actionUsed(timing.actionGymState(restored.game.state),'a'),0);
 assert.ok(cmd.execute(restored.game,'alice',{...c,requestId:'again',expectedVersion:restored.game.version},now).ok);
});
test('Paint snapshots Rage Candy Bar and keeps extensions, expiry and Restrict immunity on the correct copy',()=>{
  const {s,source,args}=prepare(),effects=require('../token-control-effects'),ctx=teams.ruleOptions(s);
  const tokenOwner=s.players.find(p=>p.id==='rival');
  tokenOwner.inventory.push({id:'ball',name:'Immunity',type:'TOKEN'});
  const apply=id=>effects.resolveRageCandyBar(s,{targetPokemonId:id,sourceEffectId:'rage-'+id},ctx);
  assert.equal(apply(source.id).result,'resolved');
  const pair=paint.preparePair(s,{...args,sourceId:'paint-rage',copyId:'temporary',inventoryId:'ball'},now);
  s.pokemonRecords.push(pair.pokemon);s.lingeringStatuses.push(...pair.statuses);
  const copied=pair.statuses[0],original=s.lingeringStatuses.find(status=>status.targetPokemonId===source.id);
  const linked=pair.pokemon.effectBuffs.filter(buff=>buff.sourceStatusId===copied.id);
  assert.deepEqual(linked.map(buff=>buff.amount),[3,252]);
  assert.equal(effects.pokemonHasRestrictImmunity(s,pair.pokemon,ctx),true);
  assert.equal(apply(pair.pokemon.id).result,'resolved');
  assert.equal(copied.durationGyms,4);assert.equal(original.durationGyms,2);
  assert.equal(pair.pokemon.effectBuffs.filter(buff=>buff.sourceStatusId===copied.id).length,2);
  original.status='expired';effects.cleanupExpiredRageEnhancements(s);
  assert.ok(linked.every(buff=>buff.status==='active'));
  copied.status='expired';effects.cleanupExpiredRageEnhancements(s);
  assert.ok(linked.every(buff=>buff.status==='expired'));
  assert.equal(effects.pokemonHasRestrictImmunity(s,pair.pokemon,ctx),false);
});

for(const sliceId of ['safe-haven','protective-custody'])test('Paint copies '+sliceId+' with its original timing and its new owner',()=>{
  const {s,source,args}=prepare(),effects=require('../token-control-effects');
  const owner=s.players.find(p=>p.id==='rival');
  owner.inventory.push({id:'token',name:'Immunity',type:'TOKEN'});
  const award=require('../victory-road-safe-haven').apply({state:s},{id:'gate',sliceId,playerId:owner.id},[{pokemonId:source.id}],now);
  s.lingeringStatuses=award.state.lingeringStatuses;s.gym++;
  const pair=paint.preparePair(s,{...args,sourceId:'paint-haven',copyId:'temporary',inventoryId:'token'},now);
  s.pokemonRecords.push(pair.pokemon);s.lingeringStatuses.push(...pair.statuses);
  const ctx=teams.ruleOptions(s);
  const blocked=actor=>effects.interceptEffectWithSubstitute(s,{effectType:'restrict',actorPlayerId:actor,targetPokemonId:pair.pokemon.id,applicationScope:'rosterInstance'},ctx);
  assert.equal(effects.safeHavenProtects(s,pair.pokemon.id,'rival',ctx),true);
  assert.equal(effects.safeHavenProtects(s,pair.pokemon.id,'a',ctx),false);
  assert.ok(blocked('rival').excludedRosterInstanceIds.includes(pair.pokemon.id));
  assert.equal(pair.statuses[0].gym,s.gym-1);
  s.phaseState['Kanto:G4']={currentPhase:'shop',flowState:'endGym'};life.settle(s,now);
  assert.equal(pair.statuses[0].status,'expired');
  assert.equal(effects.safeHavenProtects(s,source.id,'a',ctx),true);
});
test('Paint retains standalone Restrict immunity when the original loses protection',()=>{
  const {s,source,args}=prepare(),effects=require('../token-control-effects'),ctx=teams.ruleOptions(s);
  s.players.find(p=>p.id==='rival').inventory.push({id:'token',name:'Immunity',type:'TOKEN'});
  effects.createInstanceRestriction(s,{targetPokemonId:source.id,durationGyms:2},ctx);
  const ward={id:'immune',type:'buff-restrict-immune',targetPokemonId:source.id,status:'active',payload:{restrictImmune:true}};
  s.lingeringStatuses.push(ward);
  const pair=paint.preparePair(s,{...args,sourceId:'paint-immune',copyId:'tmp-token',inventoryId:'token'},now);
  s.pokemonRecords.push(pair.pokemon);s.lingeringStatuses.push(...pair.statuses);
  ward.status='removed';
  assert.equal(effects.battleLegality(s,source,source.name,ctx).legal,false);
  assert.equal(effects.battleLegality(s,pair.pokemon,pair.pokemon.name,ctx).legal,true);
});
test('Painting a Fusion with cleared access preserves its identity independently and grants no specimen',()=>{
  const {s,source,args}=prepare();
  source.fusionHistory={role:'host',visitId:'old'};
  const copy=paint.snapshot(s,{...args,sourceId:'paint-fusion'},now);
  delete source.fusionHistory;
  assert.equal(copy.paintedCopy.fusion,true);
  assert.equal(copy.fusionHistory,undefined);
  assert.ok(require('../class-scientist').isFusion(copy));
  assert.equal(require('../class-scientist').procure({state:s},copy,'paid','paint-fusion',now),null);
});
for(const type of ['fusion','inheritance'])test('Paint keeps the active '+type+' move and Ability package through Team Lock and expires timed access',()=>{
  const {s,source,args}=prepare();
  const addition={moveNames:['Steam Eruption'],abilityNames:['Regenerator'],expiresAt:'2026-12-14T11:00:00Z',sourceDonorId:'private-donor',sourceEffectId:'unrelated-receipt',
    sourceStatus:{id:'private-origin',status:'active',durationGyms:1,series:'Kanto',gym:3,expiresAtPhase:'battle-results'}};
  source.effectBuffs=[{type,donorSpecies:'Mew',moveNames:['Tackle'],abilityNames:['Synchronize'],addedAccess:[
    addition,{moveNames:['Spore'],status:'expired'},{moveNames:['Geomancy'],durationGyms:1,series:'Kanto',gym:1}]}];
  const copy=paint.snapshot(s,{...args,sourceId:'paint-package'},now);
  s.pokemonRecords.push(copy);s.players[0].badgePoints=30;
  assert.equal(copy.effectBuffs[0].addedAccess.length,1);
  assert.ok(!JSON.stringify(copy).includes('private-donor'));assert.ok(!JSON.stringify(copy).includes('private-origin'));
  addition.moveNames=[];addition.sourceStatus.status='removed';
  const build={slots:[{pokemonRecordId:copy.id,moves:['Steam Eruption'],ability:'Regenerator',assignedBadgePoints:12}]};
  const lock=teams.buildLockedTeam(s,'a',build,now);
  assert.ok(lock.ok,lock.error);assert.equal(lock.team.lockedSlots[0].setSnapshot.ability,'Regenerator');
  const context=(time=now)=>teams.createValidationContext(s,Date.parse(time)).teambuilderRuleContextForPokemon(copy).effectBuffs.find(b=>b.type===type);
  assert.deepEqual(context().moveNames,['Tackle','Steam Eruption']);
  // A timestamp can expire within the copy's Gym. Later source changes never extend it.
  const later='2026-12-14T12:00:00Z';
  assert.deepEqual(context(later).moveNames,['Tackle']);assert.deepEqual(context(later).abilityNames,['Synchronize']);
});
test('Paint checks forced Badges before spending and restores the Painter draft with the whole Action',()=>{
  const g=require('./class-elemental-fixture')('Painter'),s=g.state,timing=require('../provisional-declaration-runtime');
  const c={command:'paint',playerId:'a',targetPlayerId:'b',pokemonId:'trapped',inventoryId:'owned',expectedVersion:g.version,requestId:'paint'};
  s.phaseState['Kanto:G3']={currentPhase:'action'};s.currentPhase='action';
  timing.actionGymState(s,{create:true}).turnOrderPlayerIds=['a'];
  s.players.push({id:'b',name:'Bob',inventory:[{id:'owned',name:'Immunity',type:'TOKEN'}]});
  s.pokemonRecords.push({id:'trapped',name:'Garchomp',trainerId:'b',status:'Active',rosterType:'Active'});
  const original={id:'trap',status:'active',type:'arena-trap',series:'Kanto',gym:3,phase:'action',actorPlayerId:'a',targetPlayerId:'b',
    targetPokemonId:'trapped',applicationScope:'rosterInstance',payload:{mustBeBrought:true,forcedTeamMember:true,curseImmune:true,customization:{required:true,status:'pending'}}};
  s.lingeringStatuses.push(original);
  const cmd=require('../temporary-action-commands'),effects=require('../token-control-effects');
  s.players[0].badgePoints=0;const before=structuredClone(g);
  const denied=cmd.execute(g,'alice',c,now);assert.equal(denied.ok,false);assert.match(denied.error,/Badge/);assert.deepEqual(g,before);
  s.players[0].badgePoints=30;
  const result=cmd.execute(g,'alice',c,now);assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game)),after=saved.state,d=saved.undoFoundation.decisions.at(-1);
  const copy=after.pokemonRecords.find(p=>p.paintedCopy),ctx=teams.ruleOptions(after);
  assert.deepEqual(effects.forcedTeamRequirements(after,'a',ctx).rosterInstanceIds,[copy.id]);
  assert.ok(effects.pokemonHasCurseImmunity(after,copy,ctx));
  assert.equal(effects.opposingTeamLockReason(after,'a','b',ctx),'');
  assert.equal(d.pair.statuses[0].payload.customization,undefined);
  assert.ok(after.teambuilder.buildsByPlayerId.a[0].slots.some(slot=>slot.pokemonRecordId===copy.id));
  const undo=require('../undo-commands').execute(saved,'host',{command:'undo-action',decisionId:d.id,expectedVersion:saved.version,requestId:'undo'},now);
  assert.ok(undo.ok,undo.error);assert.deepEqual(undo.game.state.teambuilder.buildsByPlayerId,s.teambuilder.buildsByPlayerId);
  assert.deepEqual(undo.game.state.lingeringStatuses,[original]);assert.equal(timing.actionUsed(timing.actionGymState(undo.game.state),'a'),0);
});
test('Paint keeps Redline and the exact Pokémon cleansing restriction independent of rival rewards',()=>{
  const {s,source,args}=prepare(),effects=require('../token-control-effects');
  s.temporaryVendingEffects=[{id:'redline',type:'redline',status:'active',playerId:'rival',pokemonId:source.id,series:s.series,gym:s.gym}];
  s.lingeringStatuses.push({id:'contract',type:'devil-s-contract',status:'active',series:'Kanto',gym:2,durationGyms:4,targetPokemonId:source.id,payload:{startsAfterGyms:1}});
  s.players.find(p=>p.id==='rival').inventory.push({id:'token',name:'Immunity',type:'TOKEN'});
  const pair=paint.preparePair(s,{...args,sourceId:'contract-copy',copyId:'tmp',inventoryId:'token'},now);
  s.pokemonRecords.push(pair.pokemon);s.lingeringStatuses.push(...pair.statuses);
  s.temporaryVendingEffects[0].status='removed';s.lingeringStatuses[0].status='removed';
  const rules=teams.createValidationContext(s);
  assert.equal(rules.teambuilderRuleContextForPokemon(pair.pokemon).cannotBattle,true);
  assert.equal(rules.teambuilderRuleContextForPokemon(source).cannotBattle,false);
  assert.equal(effects.riskContractActive(s,'devil-s-contract',pair.pokemon.id),true);
  assert.equal(effects.riskContractActive(s,'devil-s-contract',source.id),false);
  assert.equal(s.temporaryVendingEffects.length,1);
});
for(const kind of ['arena-trap','spiderWeb','allIn','noEscape'])test('Paint carries the active '+kind+' obligation through its battle boundary',()=>{
  const {s,source,args}=prepare(),effects=require('../token-control-effects');
  const owner=s.players.find(p=>p.id==='rival');owner.badgePoints=30;
  owner.inventory.push({id:'token',name:'Immunity',type:'TOKEN'});
  const arena=kind!=='noEscape',original={id:'obligation',type:arena?'arena-trap':'victory-road-no-escape',series:s.series,
    gym:['allIn','noEscape'].includes(kind)?s.gym-1:s.gym,status:'active',targetPlayerId:owner.id,targetPokemonId:source.id,
    applicationScope:'rosterInstance',actorPlayerId:owner.id,payload:{mustBeBrought:true,curseImmune:arena,
      ...(kind==='allIn'?{allIn:true,startsAfterGyms:1,coveredGyms:4}:kind==='noEscape'?{noEscape:true,startsAfterGyms:1}:{sourceType:kind})}};
  s.lingeringStatuses.push(original);
  if(kind==='spiderWeb')owner.moveAccessGrants=[{id:'granted-move',pokemonRecordId:source.id,moveNames:['Spore'],sourceDefinitionId:'arena-trap',
    sourceStatusId:original.id,status:'active',mode:'specific-moves'}];
  const pair=paint.preparePair(s,{...args,sourceId:'copy-obligation',copyId:'tmp',inventoryId:'token'},now);
  s.pokemonRecords.push(pair.pokemon);s.lingeringStatuses.push(...pair.statuses);
  const ctx=teams.ruleOptions(s);
  assert.deepEqual(effects.forcedTeamRequirements(s,'a',ctx).rosterInstanceIds,[pair.pokemon.id]);
  assert.equal(effects.pokemonHasCurseImmunity(s,pair.pokemon,ctx),arena);
  if(kind==='spiderWeb'){
    assert.equal(pair.pokemon.effectBuffs.find(b=>b.moveNames?.includes('Spore')).sourceStatusId,pair.statuses[0].id);
    assert.equal(pair.statuses[0].payload.customization,undefined);
  }
  s.phaseState['Kanto:G3']={currentPhase:'battle-results'};
  life.settle(s,now);assert.equal(pair.statuses[0].status,'expired');
  if(kind==='allIn')assert.equal(original.status,'active');
  if(kind==='spiderWeb')assert.equal(pair.pokemon.effectBuffs.find(b=>b.moveNames?.includes('Spore')).status,'expired');
});
for(const layered of [false,true])test('Paint and Center cleanse restore the exact '+(layered?'layered ':'')+'Devolve snapshot and undo independently',()=>{
  const g=require('./class-elemental-fixture')('Painter'),s=g.state,effects=require('../token-control-effects');
  const timing=require('../provisional-declaration-runtime'),center=require('../pokemon-center-treatment'),forms=require('../team-form-rules');
  s.players.push({id:'b',name:'Rival',inventory:[{id:'owned',name:'Immunity',type:'TOKEN'}]});
  s.pokemonRecords.push({id:'original',trainerId:'b',name:'Charizard',currentSpecies:'Charizard',status:'Active',rosterType:'Active'});
  s.phaseState['Kanto:G3']={currentPhase:'action'};s.currentPhase='action';
  timing.actionGymState(s,{create:true}).turnOrderPlayerIds=['a'];
  for(const stage of layered?['Charmeleon','Charmander']:['Charmeleon']){
    const cast=effects.resolveDevolveCurse(s,{targetPokemonId:'original',sourceEffectId:'cast-'+stage},
      {...teams.ruleOptions(s),now,preEvolutionFor:()=>({ok:true,speciesName:stage})});
    assert.equal(cast.result,'resolved',cast.reason);
  }
  const applied=require('../temporary-action-commands').execute(g,'alice',{command:'paint',playerId:'a',targetPlayerId:'b',pokemonId:'original',inventoryId:'owned',
    requestId:'paint',expectedVersion:g.version},now);
  assert.ok(applied.ok,applied.error);assert.match(applied.outcome.summary,layered?/Charmander/:/Charmeleon/);
  const game=JSON.parse(JSON.stringify(applied.game)),state=game.state,painter=state.players[0],decision=game.undoFoundation.decisions.at(-1);
  const copy=state.pokemonRecords.find(p=>p.paintedCopy),original=state.pokemonRecords.find(p=>p.id==='original');
  const first=forms.committedSpecies(original),originalSnapshot=structuredClone(original);
  assert.equal(forms.committedSpecies(copy),first);
  const session={id:'center',actionVisitId:'center-visit',freeTreatmentLimit:2};state.pokemonCenterSessions=[session];
  const cures=center.targets(state,painter,'curse');
  assert.equal(cures.length,layered?2:1);assert.ok(cures.every(row=>decision.pair.statuses.some(s=>row.id==='lingering::'+s.id)));
  const treatments=[];
  for(const choice of cures){
    center.treat(game,painter,session,{requestId:choice.id,treatmentType:'curse',targetId:choice.id},now);
    treatments.push(game.undoFoundation.decisions.at(-1));assert.deepEqual(original,originalSnapshot);
  }
  assert.equal(forms.committedSpecies(copy),'Charizard');
  assert.ok(require('../class-paint-action').reason(game,decision));
  for(const d of treatments.reverse()){assert.equal(center.reason(game,d),'');center.reverse(game,d);}
  assert.equal(forms.committedSpecies(copy),first);assert.equal(require('../class-paint-action').reason(game,decision),'');
  require('../class-paint-action').reverse(game,decision);assert.deepEqual(original,originalSnapshot);
});
