'use strict';
const authority=require('./metamorphosis-authority');
function execute(game,userId,input,now=new Date().toISOString(),copySource) {
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId)return fail(401,'Sign in to use Metamorphosis.');
  if(!require('./room-authority').controlledTrainerIds(game,userId).includes(input.playerId))return fail(403,'Only the Trainer may choose Metamorphosis.');
  if(input.command!=='metamorphosis'||!['transform','skip'].includes(input.choice)||typeof input.requestId!=='string'||!input.requestId.trim()||input.requestId.length>160)return fail(400,'Choose a transformation or skip Metamorphosis.');
  const fingerprint=JSON.stringify([input.playerId,input.choice,input.pokemonId||'',input.targetSpecies||'']);
  const receipt=(game.metamorphosisReceipts||[]).find(r=>r.userId===userId&&r.requestId===input.requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'The request belongs to another decision.');
  if(!Number.isInteger(input.expectedVersion)||input.expectedVersion!==game.version)return fail(409,'Reload before choosing Metamorphosis.');
  const context=authority.context(game,input.playerId,copySource);
  if(!context.ok)return fail(409,context.reason);
  if(require('./provisional-declaration-runtime').blockingActivity(game.state))return fail(409,'Finish the pending interaction first.');
  let pokemon,selected;
  if(input.choice==='transform') {
    if(!context.pokemonIds.includes(input.pokemonId))return fail(409,'Choose a Bug Pokémon you brought this Battle Phase.');
    selected=authority.replacements(game.state).choices.find(row=>row.displayName===input.targetSpecies);
    if(!selected)return fail(409,'Choose a legal Bug species at or below the displayed ceiling.');
    pokemon=game.state.pokemonRecords.find(p=>p.id===input.pokemonId);
  }
  const next=structuredClone(game),s=next.state,id=`metamorphosis:${s.series}:${s.gym}:${input.playerId}:${input.requestId}`;
  try {
    if(pokemon) {
      require('./payday-costs').commit(next,{paymentId:`payday:${id}`,sourceEffectId:id,payerId:input.playerId},now);
      const start=require('./pokemon-acquisition-record').startingFields(selected.displayName,s.series,now);
      const replacement={...require('./pokemon-reroll-plan').permanentSpeciesPatch(pokemon,start.name,selected,'Metamorphosis'),
        ...start,acquiredSpeciesName:selected.displayName,acquiredSpeciesId:require('./pokemon-identity').normalizePokemonApiName(selected.displayName)};
      // Completed teams are immutable history. Future drafts use the changed
      // roster record through normal team validation and species access.
      s.pokemonRecords[s.pokemonRecords.findIndex(p=>p.id===pokemon.id)]=replacement;
      require('./team-rule-context').syncOwnershipLists(s,input.playerId);
    }
  } catch(error){return fail(409,error.message);}
  (s.metamorphosisUses||=[]).push({id,playerId:input.playerId,series:s.series,gym:s.gym,choice:input.choice,pokemonId:pokemon?.id||'',targetSpecies:selected?.displayName||'',historicalBattleSourceId:context.sourceId,
    ...(context.classInstanceId?{classInstanceId:context.classInstanceId}:{}),decidedAt:now});
  const entry={id,type:'metamorphosis',action:'pokemon',category:'pokemon',item:pokemon?`${pokemon.name} transformed into ${selected.displayName}.`:'Skipped Metamorphosis.',playerIds:[input.playerId],linkedEventId:id,responseId:'metamorphosis',series:s.series,gym:s.gym,phase:'battle-results',timestamp:now,undoable:true};
  (s.log||=[]).unshift(entry);
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(require('./referee-resolution-undo').capture(game,next,entry));
  (next.metamorphosisReceipts||=[]).push({userId,requestId:input.requestId,fingerprint});next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
module.exports={execute};
