'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../class-current-transfer'),effects=require('../token-control-effects');
const families={'badge-hex':{badgeRequirementIncrease:1},'move-seal':{maxMoves:2},'ability-seal':{naturalAbilitiesOnly:true},'item-burial':{cannotHoldItem:true}};
function seed(game,family){
 const s=game.state;s.lingeringStatuses=[];
 return effects.createStatus(s,{type:'graveyard-'+family,name:family,sourceType:'graveyard',sourceEffectId:'rite-action',actorPlayerId:'other',targetPlayerId:'a',targetPokemonId:'donor',targetPokemonName:'Pikachu',selectedTargetType:'pokemon',applicationScope:'selectedRosterInstances',affectedRosterInstanceIds:['donor'],duration:'gym',durationGyms:1,expiresAtSeries:'Kanto',expiresAtGym:4,expiresAtPhase:'start',payload:families[family]},{series:'Kanto',gym:3,phase:'action',now:'original',makeId:()=> 'rite-status'});
}
for(const family of Object.keys(families))for(const mode of ['success','presence','substitute','benched','submitted'])test(family+' '+mode,()=>{
 const g=['benched','submitted'].includes(mode)?require('./current-transfer-locked-fixture')():require('./current-transfer-fixture')();
 const status=seed(g,family);
 if(mode==='benched'){const team=g.state.battleTeams['Kanto:G3'].a;team.lockedSlots=team.lockedSlots.slice(2);team.selected=['wrong'];}
 if(mode==='submitted'){
  const team=g.state.battleTeams['Kanto:G3'].a,slot=team.lockedSlots[1].setSnapshot;
  if(family==='ability-seal')slot.ability='Levitate';
  if(family==='item-burial')slot.item='Leftovers';
 }
 if(mode==='presence')Object.assign(require('./double-major-test-fixture')(g.state,'a','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});
 if(mode==='substitute')g.state.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'target',payload:{blocksNextAffectingEffect:true}});
 const before=structuredClone(g),cmd={command:'current-transfer',playerId:'a',pokemonId:'donor',targetPokemonId:'target',buffId:status.id,requestId:'transfer',expectedVersion:g.version};
 let r=api.execute(g,'alice',cmd,'now');assert.deepEqual(g,before);if(mode==='submitted'&&family==='badge-hex'){assert.match(r.error,/Badge assignment/);return;}assert.equal(r.ok,true,r.error);
 if(mode==='presence'){const e=r.game.state.interactionEvents[0];r=require('../class-presence-choice').execute(r.game,'alice',{playerId:'a',activityId:e.id,requestId:'protect',expectedVersion:r.game.version,protect:true,pokemonIds:['target']},'later');assert.equal(r.ok,true,r.error);}
 const saved=JSON.parse(JSON.stringify(r.game)),rite=saved.state.lingeringStatuses.find(x=>x.id===status.id),blocked=['presence','substitute'].includes(mode);
 assert.equal(rite.targetPokemonId,blocked?'donor':'target');assert.equal(rite.sourceEffectId,status.sourceEffectId);assert.equal(rite.expiresAtGym,4);assert.deepEqual(rite.payload,status.payload);
 const check=require('../server-team-rules').createValidationContext(saved.state).teambuilderRuleContextForPokemon;const p=saved.state.pokemonRecords.find(p=>p.id===rite.targetPokemonId);for(const [key,value] of Object.entries(families[family]))assert.equal(check(p)[key],value);
 if(mode==='submitted'){
  const windows=saved.state.phaseState['Kanto:G3'].battlePhase.revisionWindows;
  assert.deepEqual(windows.map(w=>w.affectedPokemonRecordId),['target']);assert.equal(windows[0].requiredChange.currentTransferId,saved.state.currentTransferUses[0].id);
 }
 const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);assert.deepEqual(saved.state.lingeringStatuses,before.state.lingeringStatuses);assert.deepEqual(saved.state.battleTeams,before.state.battleTeams);
});
