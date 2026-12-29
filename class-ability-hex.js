'use strict';

const effects = require('./token-control-effects');
const {openSlotWindows} = require('./referee-set-repair-window');
const abilities = Object.freeze(['Truant','Slow Start','Stall']);
const type = 'curse-ability-hex';
const key = state => `${state.series}:G${Number(state.gym)}`;

function lockedSlot(state,playerId,pokemonId){
  const team=state.battleTeams?.[key(state)]?.[playerId];
  if(!team?.locked||!pokemonId)return;
  const matches=(team.lockedSlots||[]).filter(slot=>slot?.pokemonRecordId===pokemonId);
  if(matches.length===1&&matches[0].setSnapshot)return matches[0];
}

function overwrite(slot,ability){
  slot.setSnapshot.ability=ability;
  for(const set of slot.adaptiveSets||[])set.ability=ability;
}

// The confirmed draft can already contain the forced Ability. Read only the
// Ability fields from the server-protected, owner-only revision baseline.
function restore(state,origin,slot,draft){
  const windows=state.phaseState[key(state)].battlePhase.revisionWindows||[];
  const prior=windows.find(w=>w.sourceActivityId===origin.sourceEffectId&&w.affectedPokemonRecordId===slot.pokemonRecordId&&
    w.scopeBaseline?.abilityHex)?.scopeBaseline.abilityHex;
  if(!prior||!Object.hasOwn(prior,'draft')||!Object.hasOwn(prior,'locked')||
    !Array.isArray(prior.adaptive)||prior.adaptive.length!==(slot.adaptiveSets||[]).length)
    throw Error('Restore the original Ability Hex revision before applying Martyrdom.');
  const restoreField=(set,value)=>{
    if(value===null)delete set.ability;
    else set.ability=value;
  };
  restoreField(draft,prior.draft);
  restoreField(slot.setSnapshot,prior.locked);
  for(const [i,set] of (slot.adaptiveSets||[]).entries())restoreField(set,prior.adaptive[i]);
}

// Resolve against the public Active Roster. The anchor only supplies the
// standard Curse's species key. No party or draft participates in targeting.
function resolve(s,event,options){
  const p=event.payload;
  if(!require('./class-sage-sabotage').sabotage(s)||!abilities.includes(p.forcedAbility))
    throw Error('Ability Hex requires a legal Ability during Sabotage.');
  const [anchor]=require('./ability-hex-command').matching(s,p);
  if(!anchor)return {result:'noEffect',statusIds:[],reason:'Ability Hex found no eligible '+p.speciesName+'.'};
  const definition={statusType:type,statusName:'Ability Hex',payload:{forcedAbility:p.forcedAbility,
    phaseScope:{series:s.series,gym:Number(s.gym),phase:'battle'}}};
  const result=effects.resolveStandardCurse(s,{id:'referee-status:ability-hex:'+event.id,
    tokenId:p.tokenId,sourceType:'trainer-class',actorPlayerId:event.actorPlayerId,sourcePlayerId:event.actorPlayerId,
    sourceEffectId:event.id,targetPokemonId:anchor.id,durationGyms:1,excludedRosterInstanceIds:p.excludedRosterInstanceIds||[]},
    {...options,abilityHex:definition});
  if(result.status){
    result.status.duration='This Battle Phase';
    // The effective Ability is the first active overwrite in the standard set rules.
    const rows=s.lingeringStatuses,index=rows.indexOf(result.status);
    if(index>0)rows.unshift(...rows.splice(index,1));
    result.reason='Ability Hex · '+p.speciesName+' must use '+p.forcedAbility+' this Battle Phase.';
  }else if(result.result==='noEffect')result.reason='All matching Pokémon were protected from Ability Hex.';
  return result;
}

// Only after defenses and Cursed Mark have settled may we look at locked sets.
// Prepare every affected set before freezing any unrelated-slot baseline.
function revise(s,event,now,shifted=null){
  const phase=s.phaseState[key(s)],ability=event.payload.forcedAbility;
  const statuses=shifted?[shifted]:s.lingeringStatuses.filter(t=>t.sourceEffectId===event.id&&t.type===type);
  const context={state:s,series:s.series,gym:s.gym,phase:'battle'};
  for(const [playerId,team] of Object.entries(s.battleTeams?.[key(s)]||{})){
    if(!team.locked)continue;
    const slots=team.lockedSlots.filter(slot=>{
      const p=s.pokemonRecords.find(r=>r.id===slot.pokemonRecordId);
      return p&&statuses.some(status=>effects.statusAffectsPokemon(status,p,context));
    });
    if(!slots.length)continue;
    const build=s.teambuilder?.buildsByPlayerId?.[playerId]?.find(b=>b.id===s.teambuilder.activeBuildByPlayerId?.[playerId]);
    const originals=slots.map(slot=>{
      const drafts=build?.slots.filter(r=>r.pokemonRecordId===slot.pokemonRecordId);
      if(drafts?.length!==1||!slot.setSnapshot)throw Error('Restore the affected locked draft before resolving Ability Hex.');
      const draft=drafts[0],original=baseline(slot,draft);
      overwrite(slot,ability);
      draft.ability=ability;
      return original;
    });
    openSlotWindows({state:s,phase,team,playerId,build,slots,activity:event,now,prefix:'ability-hex',name:'Ability Hex',
      reason:'Ability Hex changed the required Ability.',instruction:'Use '+ability+' and confirm the affected set.'});
    const windows=phase.battlePhase.revisionWindows.slice(-slots.length);
    windows.forEach((w,i)=>{
      w.scopeBaseline.abilityHex=originals[i];
      w.id='ability-hex:'+require('node:crypto').randomUUID();
    });
  }
}
function baseline(slot,draft){
  return {draft:draft.ability??null,locked:slot.setSnapshot.ability??null,
    adaptive:(slot.adaptiveSets||[]).map(set=>set.ability??null)};
}
module.exports = {abilities,type,lockedSlot,restore,overwrite,resolve,revise};
