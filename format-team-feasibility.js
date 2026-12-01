'use strict';
// Read-only search. Exhausted work budgets are unresolved, never an ineligibility
// result: silently dropping a legal slice would change the wheel probabilities.
const teams=require('./server-team-rules');
const validation=require('./team-build-validation');
const roster=require('./team-rule-context');
const data=require('./pokemon-build-data');
const identity=require('./pokemon-identity');
function assess(state,playerId,format,{now=Date.now(),maxNodes=50000}={}){
  if(!['monotype','type-clause'].includes(format))throw Error('Unknown team constraint.');
  const context=teams.createValidationContext(state,now),player=state.players.find(p=>p.id===playerId);
  if(!player)return {status:'blocked',reason:'Trainer is missing.'};
  if(context.controlTokenEffects.pendingArenaTrapCustomizations(state,playerId,context.controlTokenEffectOptions()).length)
    return {status:'blocked',reason:'Finish pending Arena Trap customization before testing feasibility.'};
  const size=roster.partyFormats(state,playerId).includes('late-registration')?6:roster.teamSize(state,playerId),budget=Number(player.badgePoints||0),rows=[];
  if(!Number.isInteger(size)||size<1)return {status:'blocked',reason:'Team size is unresolved.'};
  const individual={...context,formatTeamErrors:()=>[],tokenControlController:{validateDraftArenaTrapRequirements:()=>({errors:[]})},rangerPermitItemValidation:()=>[]};
  for(const pokemon of context.battleRosterForPlayer(playerId)){
    const options=[];
    for(const form of context.battleFormOptionsForPokemon(pokemon).filter(f=>f.isLegal)){
      const slot={pokemonRecordId:pokemon.id,selectedBattleSpecies:form.species,moves:[]};
      slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot(slot);
      const species=data.pokemon[identity.normalizePokemonApiName(form.species)]||data.pokemon[identity.teambuilderDataKey(form.species)];
      if(!species?.types?.length)return {status:'blocked',reason:'A candidate Type catalogue is unavailable.'};
      if(slot.assignedBadgePoints>budget||!validation.validate({slots:[slot],gym:state.gym},playerId,individual).valid)continue;
      // Species with identical Types and Badge cost are interchangeable for this
      // search only when final validation agrees; keep each actual form.
      options.push({slot,types:species.types,cost:slot.assignedBadgePoints});
    }
    if(options.length)rows.push({id:pokemon.id,options:options.sort((a,b)=>a.cost-b.cost)});
  }
  if(rows.length<size||format==='monotype'&&size<3)return {status:'impossible',reason:'Not enough eligible roster Pokémon.'};
  let nodes=0,limited=false,answer=null;
  const desiredTypes=format==='monotype'?[...new Set(rows.flatMap(r=>r.options.flatMap(o=>o.types)))]:[null];
  for(const sharedType of desiredTypes){
    const first=sharedType?rows.filter(r=>r.options.some(o=>o.types.includes(sharedType))):rows;
    if(sharedType&&first.length<3)continue;
    function search(slots,ids,cost,types,start){
      if(++nodes>maxNodes){limited=true;return false;}
      if(slots.length===size){
        if(validation.validate({slots,gym:state.gym},playerId,context).valid){answer=slots;return true;}
        return false;
      }
      const head=sharedType&&slots.length<3,pool=head?first:rows;
      for(let i=start;i<pool.length;i++){
        const row=pool[i];if(ids.has(row.id))continue;
        for(const option of row.options){
          if(cost+option.cost>budget||head&&!option.types.includes(sharedType)||format==='type-clause'&&option.types.some(t=>types.has(t)))continue;
          const next=[...slots,option.slot],nextIds=new Set([...ids,row.id]),nextTypes=new Set([...types,...option.types]);
          if(search(next,nextIds,cost+option.cost,nextTypes,head&&next.length===3?0:i+1))return true;
          if(limited)return false;
        }
      }
      return false;
    }
    if(search([],new Set(),0,new Set(),0))return {status:'feasible',slots:answer,nodes};
    if(limited)return {status:'blocked',reason:'Feasibility search needs further evaluation.',nodes};
  }
  return {status:'impossible',reason:'No legal team satisfies the format and current team requirements.',nodes};
}
module.exports={assess};
