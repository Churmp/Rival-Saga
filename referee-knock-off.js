"use strict";
const effects = require('./token-control-effects.js');
const key = value => String(value || '').trim().toLowerCase();
function resolve(state, activity, options) {
  const input=activity.payload, matches=(state.pokemonRecords || []).filter(p=>p.id===input.targetPokemonId);
  if(matches.length!==1 || !effects.standardCurseTarget(state,matches[0],options).ok) return {result:'systemFailure',reason:'The exact Active target is unavailable.'};
  const pokemon=matches[0],owner=state.players.find(p=>p.id===pokemon.trainerId);
  if(input.targetPlayerId && input.targetPlayerId!==owner.id) return {result:'systemFailure',reason:'The target owner changed.'};
  const guess=String(input.moveName || '').trim(),kind=input.choiceKind;
  if(!guess || !['item','tm'].includes(kind)) return {result:'systemFailure',reason:'Name an Item or TM move.'};
  const team=state.battleTeams?.[state.series+':G'+state.gym]?.[owner.id];
  const draft=(state.teambuilder?.buildsByPlayerId?.[owner.id] || []).find(b=>b.id===state.teambuilder.activeBuildByPlayerId?.[owner.id]);
  const slots=(team?.locked ? team.lockedSlots : draft?.slots) || [];
  const selected=slots.filter(s=>s.pokemonRecordId===pokemon.id);
  if(selected.length>1) return {result:'systemFailure',reason:'The target set identity is ambiguous.'};
  const slot=selected[0]?.setSnapshot || selected[0];
  const miss=()=>({result:'noEffect',reason:'Knock Off did not remove a resource.',statusIds:[]});
  if(!slot) return miss();
  let linkedId='';
  if(kind==='item') {
    if(key(slot.item)!==key(guess)) return miss();
    linkedId=slot.itemInventoryItemId || '';
  } else {
    if(!(slot.moves || []).some(m=>key(m)===key(guess))) return miss();
    const source=(slot.moveProvenance || []).find(m=>key(m.moveName)===key(guess));
    if(source?.source!=='tm') return miss();
    linkedId=source.inventoryRecordId || '';
  }
  const candidates=(owner.inventory || []).filter(r=>effects.inventoryResourceCategory(r)===(kind==='item'?'Item':'TM') && key(effects.inventoryResourceName(r))===key(guess) && (!linkedId || r.id===linkedId)).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  const resource=candidates[0];if(!resource)return miss();
  if(!resource.id || state.players.flatMap(p=>p.inventory || []).filter(r=>r.id===resource.id).length!==1)return {result:'systemFailure',reason:'The inventory resource identity is ambiguous.'};
  if(effects.isMasterBallResource(resource) || effects.playerHasActiveSafeguard(state,owner.id,kind==='item'?'itemDestroy':'tmDestroy',options))return miss();
  const protection=effects.interceptEffectWithSubstitute(state,{effectType:'knock-off-curse',isCurse:true,applicationScope:'rosterInstance',targetPokemonId:pokemon.id,selectedRosterInstanceIds:[pokemon.id],sourceEffectId:activity.id,sourcePlayerId:activity.actorPlayerId},options);
  if(protection.excludedRosterInstanceIds.includes(pokemon.id))return {result:'negated',reason:'Knock Off was stopped by protection.',statusIds:protection.consumedStatusIds || []};
  owner.inventory.splice(owner.inventory.findIndex(r=>r.id===resource.id),1);
  if(kind==='item') {
    slot.item='';slot.itemInventoryItemId='';
    if(pokemon.heldItemInventoryId===resource.id){pokemon.heldItem='';pokemon.heldItemInventoryId='';}
    for(const build of state.teambuilder?.buildsByPlayerId?.[owner.id] || [])for(const row of build.slots || []) if(row.itemInventoryItemId===resource.id){row.item='';row.itemInventoryItemId='';}
  } else if(team?.locked) {
    const runtime=require('./server-team-rules.js').createAccess(state,Date.parse(options.now));
    require('./referee-move-repair.js').open(state,{...activity,payload:{...input,resourceName:guess}},options.now,{playerId:owner.id,sourceName:'Knock Off',affected:locked=>{
      const record=state.pokemonRecords.find(p=>p.id===locked.pokemonRecordId);
      if(!record)return false;
      return !runtime.legalMoveOptionsForPokemon({...record,name:locked.selectedBattleSpecies || record.name},owner,{pokemonRecord:record}).some(m=>key(m.name)===key(guess));
    }});
  }
  return {result:'resolved',reason:'Knock Off removed the guessed resource.',statusIds:[],resultData:{targetPokemonId:pokemon.id,destroyedInventoryRecordId:resource.id,choiceKind:kind}};
}
module.exports={resolve(state,activity,options){try{return resolve(state,activity,options);}catch{return {result:'systemFailure',reason:'The private set could not be safely updated. Restore its active draft before resolving.'};}}};
