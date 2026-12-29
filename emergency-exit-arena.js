'use strict';
const arena=require('./arena-trap-authority');
const effects=require('./token-control-effects');
const team=require('./team-rule-context');
const identity=require('./pokemon-identity');
const {randomUUID}=require('node:crypto');

// Evaluate the replacement with this one lock removed. All independent forced
// members, Badge requirements, Bans and Restricts still count.
function choices(s,owner,mons,rootId,ids){
  const rows=[];
  for(const trap of s.lingeringStatuses||[]){
    if(trap.type!=='arena-trap'||trap.status!=='active'||trap.sourceEffectId!==rootId||!ids.includes(trap.id)||
       trap.targetPlayerId!==owner||trap.payload?.grantedCustomizations?.length||
       !mons.some(p=>p.id===trap.targetPokemonId)||!trap.payload?.forcedTeamMutation||
       s.battleTeams?.[trap.payload.forcedTeamMutation.battleTeamKey]?.[owner]?.locked)continue;
    const state={...s,lingeringStatuses:s.lingeringStatuses.filter(r=>r!==trap)};
    const now=new Date().toISOString(),checks=arena.providers(state,now);
    const player=s.players.find(p=>p.id===owner);
    const targetIds=mons.filter(p=>p.id!==trap.targetPokemonId&&!effects.pokemonHasArenaTrap(state,p,checks.options)&&
      arena.forcedSlotEligibility(state,p,player,now,checks).ok).map(p=>p.id);
    if(targetIds.length)rows.push({kind:'arena-trap',buffId:trap.id,pokemonId:trap.targetPokemonId,
      pokemonName:trap.targetPokemonName,label:trap.name,targetIds});
  }
  return rows;
}
function options(s,now){
  return {...arena.providers(s,now).options,now,teamSizeForPlayer:id=>team.teamSize(s,id),
    battleTeamKey:()=>s.series+':G'+s.gym,makeId:prefix=>prefix+':'+randomUUID()};
}
function detach(game,trap,now){
  const s=game.state,m=trap.payload.forcedTeamMutation,id=trap.targetPokemonId,owner=trap.targetPlayerId;
  const build=arena.prepareCurrentDraft(s,owner),party=s.battleTeams?.[m.battleTeamKey]?.[owner];
  const i=build.slots.findIndex(r=>r.pokemonRecordId===id),j=party?.selected.indexOf(id);
  if(build.id!==m.buildId||i<0||!party||j<0||party.locked)throw Error('Restore the original Arena Trap team first.');
  const root=game.undoFoundation?.decisions.findLast(d=>d.activityId===trap.sourceEffectId&&d.type==='undoRefereeResolution'&&d.status==='available');
  const before=key=>root?.changes.find(c=>c.key===key)?.before;
  const old=before('teambuilder')?.buildsByPlayerId?.[owner]?.find(b=>b.id===build.id);
  const oldTeam=before('battleTeams')?.[m.battleTeamKey]?.[owner];
  trap.status='redirected';
  // Keep voluntary picks and any other independent lock on this same member.
  const opts=options(s,now);
  if(!effects.forcedTeamRequirements(s,owner,opts).rosterInstanceIds.includes(id)){
    if(m.insertedIntoBuild){
      if(i===build.slots.length-1&&i>=(old?.slots?.length||0))build.slots.pop();
      else build.slots[i]=structuredClone(old?.slots?.[m.buildSlotIndex]||{slotIndex:i,pokemonRecordId:''});
      build.slotCount=Math.max(old?.slotCount||team.teamSize(s,owner),build.slots.length);
    }else{
      const prior=old?.slots?.find(r=>r.pokemonRecordId===id);
      const applied=root?.expected.teambuilder?.buildsByPlayerId?.[owner]?.find(b=>b.id===build.id)?.slots?.[m.buildSlotIndex];
      for(const key of ['assignedBadgePoints','selectedBattleSpecies','selectedBattleForm']){
        if(!prior||!applied||build.slots[i][key]!==applied[key])continue;
        if(Object.hasOwn(prior,key))build.slots[i][key]=prior[key];
        else delete build.slots[i][key];
      }
    }
    if(m.insertedIntoBattleTeam){
      for(const k of ['selected','selectedBattleSpecies','badgeBoosts']){
        if(j===party[k].length-1&&j>=(oldTeam?.[k]?.length||0))party[k].pop();
        else party[k][j]=oldTeam?.[k]?.[m.battleTeamSlotIndex]??(k==='badgeBoosts'?0:'');
      }
    }else if(oldTeam){
      const priorIndex=oldTeam.selected.indexOf(id);
      if(party.badgeBoosts[j]===m.minimumBadgePoints)party.badgeBoosts[j]=oldTeam.badgeBoosts?.[priorIndex]||0;
      if(party.selectedBattleSpecies[j]===root.expected.battleTeams?.[m.battleTeamKey]?.[owner]?.selectedBattleSpecies?.[m.battleTeamSlotIndex])
        party.selectedBattleSpecies[j]=oldTeam.selectedBattleSpecies?.[priorIndex]||'';
    }
  }
  party.forcedMemberStatusIds=party.forcedMemberStatusIds.filter(x=>x!==trap.id);
  effects.refreshForcedTeamRepairState(s,owner,opts);
}
function attach(s,trap,pokemon,now){
  const owner=pokemon.trainerId,checks=arena.providers(s,now);
  const legal=arena.forcedSlotEligibility(s,pokemon,s.players.find(p=>p.id===owner),now,checks);
  if(!legal.ok)throw Error(legal.reason);
  const spider=trap.payload.sourceType==='spiderWeb';
  const types=require('./pokemon-build-data').pokemon[identity.teambuilderDataKey(legal.species)]?.types||[];
  const opts={...options(s,now),battleTierForPokemon:checks.tier,requiredBadgePointsForPokemon:checks.required,
    naturalBattleTier:()=>legal.naturalBattleTier,tierIndexForName:require('./team-form-rules').tierIndex,
    spiderWeb:spider?{customizationAvailable:types.some(t=>t==='Bug'||t==='Ground')}:null};
  const {customization,compensationRequired,optionalCustomization}=effects.arenaTrapCompensation(s,pokemon,opts);
  const key=identity.pokemonRuleKey(pokemon.name);
  Object.assign(trap,{status:'active',targetPokemonId:pokemon.id,targetPokemonName:pokemon.name,targetPokemonNameKey:key,
    speciesId:key,selectedSpeciesId:key,selectedRosterInstanceId:pokemon.id,selectedRosterInstanceIds:[pokemon.id],
    affectedRosterInstanceIds:[pokemon.id],excludedRosterInstanceIds:[]});
  Object.assign(trap.payload,{rosterInstanceId:pokemon.id,battleTierAtResolution:customization.pokemonBattleTier,
    naturalBattleTierAtResolution:customization.naturalBattleTier,customization:{...customization,sourceStatusId:trap.id},
    compensationStatus:compensationRequired?'pendingChoice':optionalCustomization?'optionalChoice':'notRequired'});
  const m=trap.payload.forcedTeamMutation=effects.applyForcedTeamMutation(s,trap,pokemon,opts);
  const slot=arena.prepareCurrentDraft(s,owner).slots[m.buildSlotIndex];
  slot.selectedBattleSpecies=slot.selectedBattleForm=legal.species;
  s.battleTeams[m.battleTeamKey][owner].selectedBattleSpecies[m.battleTeamSlotIndex]=legal.species;
}
module.exports={choices,detach,attach};
