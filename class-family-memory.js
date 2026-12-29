'use strict';
const equal=require('node:util').isDeepStrictEqual;
const history=require('./completed-battle-targets');
const inheritance=require('./inheritance-capture');
function view(game,playerId,continuationId,copySource) {
  const s=game.state;
  if(!s || require('./provisional-declaration-runtime').phaseFor(s)!=='battle-results' ||
    !(copySource||require('./class-ability-source').forAbility(s,playerId,'winstrate-family.family-memory',undefined,continuationId))?.record)return null;
  const gymId=s.series+':G'+Number(s.gym);
  const swaps=(game.legacySubstituteReceipts||[]).filter(r=>r.playerId===playerId&&r.gymId===gymId&&r.status==='confirmed');
  if(swaps.length!==1)return null;
  const [swap]=swaps,records=s.pokemonRecords||[];
  if(swap.memoryId||(s.effectOperations||[]).some(op=>op.operationType==='rescueShelter'&&op.releaseSource?.kind==='family-memory'&&op.releaseSource?.substituteId===swap.id))return null;
  const donor=records.find(p=>p.id===swap.incomingId);
  if(!donor||donor.trainerId!==playerId||!['inactive','battle-box'].includes(require('./legacy-roster').pool(donor))||
    records.filter(p=>p.id===donor.id).length!==1||donor.reserved||donor.breederStatus?.status||donor.dragonDenStatus?.status||donor.silphCoStatus?.status)return null;
  const completed=history.completionCandidate(game,s.series,s.gym);
  if(!completed.ok||!equal(completed.source,game.latestCompletedBattleTargets))return null;
  const brought=new Set([swap.outgoingId]);
  for(const record of s.battleRecords.filter(r=>completed.source.battleRecordIds.includes(r.id))){
    for(const side of [1,2])if(record['player'+side+'Id']===playerId)
      for(const mon of record['player'+side+'Pokemon'])brought.add(mon.pokemonId);
  }
  const targets=records.filter(p=>p.id!==donor.id&&p.trainerId===playerId&&brought.has(p.id)&&
    require('./team-build-validation').permanentlyOwned(s,p,playerId)&&records.filter(other=>other.id===p.id).length===1);
  return targets.length?{playerId,substituteId:swap.id,donorId:donor.id,recipientIds:targets.map(p=>p.id)}:null;
}
function validate(game,playerId,donorId,recipientId,continuationId,copySource) {
  const row=view(game,playerId,continuationId,copySource);
  if(row?.donorId!==donorId||!row?.recipientIds.includes(recipientId))throw Error('Choose the confirmed Legacy substitute and one of your brought Pokémon during Battle Results.');
  return row;
}
function grant(game,choice,id,recipientId,now) {
  const s=game.state,donor=s.pokemonRecords.find(p=>p.id===choice.donorId),recipient=s.pokemonRecords.find(p=>p.id===recipientId);
  const key=donor.currentSpecies||donor.name,identity=require('./pokemon-identity'),dex=require('./pokemon-build-data').pokemon;
  const species=dex[identity.normalizePokemonApiName(key)]||dex[identity.teambuilderDataKey(key)];
  if(!species)throw Error('The substitute’s move and Ability access is unavailable.');
  const access=inheritance.capture(s,donor,species,now);
  if(!access.moveNames.length||!access.abilityNames.length)throw Error('The substitute’s move and Ability catalogue is incomplete.');
  const before=structuredClone(recipient.effectBuffs);
  inheritance.replaceCurrent(recipient,id,now);
  (recipient.effectBuffs||=[]).push({id,type:'inheritance',duration:'permanent',status:'active',clearable:true,sourceType:'class',
    sourceName:'Family Memory',sourceEffectId:id,donorId:donor.id,donorSpecies:key,label:'Family Memory: '+key,createdAt:now,series:s.series,gym:s.gym,...access});
  game.legacySubstituteReceipts.find(r=>r.id===choice.substituteId).memoryId=id;
  return {id,substituteId:choice.substituteId,recipientId,before,after:structuredClone(recipient.effectBuffs)};
}
function reason(game,patch){
  const p=game.state.pokemonRecords.find(p=>p.id===patch.recipientId);
  return equal(p?.effectBuffs,patch.after)&&game.legacySubstituteReceipts?.some(r=>r.id===patch.substituteId&&r.memoryId===patch.id)
    ?'':'Undo later changes to the inherited access first.';
}
function reverse(game,patch){
  const p=game.state.pokemonRecords.find(p=>p.id===patch.recipientId);
  if(patch.before===undefined)delete p.effectBuffs;else p.effectBuffs=structuredClone(patch.before);
  delete game.legacySubstituteReceipts.find(r=>r.id===patch.substituteId).memoryId;
}
module.exports={view,validate,grant,reason,reverse};
