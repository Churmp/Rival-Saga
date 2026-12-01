'use strict';

const history = require('./completed-battle-targets');
const transfers = require('./victory-road-forced-trade');
const supported = roll => roll?.gateId === 'roster' && roll.sliceId === 'roster-roulette';

// Bind the source before responses; delayed returns retain these exact selections.
function source(game, roll) {
  if (!supported(roll)) throw Error('This is not a Roster Roulette reward.');
  const battleSource = transfers.source(game, roll);
  const choices = transfers.candidates(game, roll).map(p => ({
    pokemonId: p.pokemonId,
    ownerId: p.trainerId
  }));
  return { battleSource, historicalBattleSourceId: history.sourceId(battleSource), choices };
}

function shuffle(rows,draw){const result=[...rows];for(let i=result.length-1;i>0;i--){const j=draw(i+1);if(!Number.isInteger(j)||j<0||j>i)throw Error('Invalid shuffle draw.');[result[i],result[j]]=[result[j],result[i]];}return result;}
function prepare(game,roll,selected,now,{excludedPokemonIds=[],insuranceChoices={},guardianChoices={},sourceId=roll.id,draw=require('node:crypto').randomInt}={}){
 const original=game.state,state={...original,lingeringStatuses:structuredClone(original.lingeringStatuses||[])},effects=require('./token-control-effects'),legal=require('./victory-road-chairs').candidates(state),excluded=[];
 let participants=selected.filter(c=>{const ok=!excludedPokemonIds.includes(c.pokemonId)&&legal.some(p=>p.pokemonId===c.pokemonId&&p.trainerId===c.ownerId);if(!ok)excluded.push(c);return ok;});
 const options={series:state.series,gym:state.gym,phase:require('./provisional-declaration-runtime').phaseFor(state),seriesOrder:state.seriesOrder,now};
 participants=participants.filter(c=>{if(c.ownerId===roll.playerId)return true;const block=effects.interceptEffectWithSubstitute(state,{effectType:'forced-trade',sourceEffectId:sourceId,sourcePlayerId:roll.playerId,actorPlayerId:roll.playerId,applicationScope:'rosterInstance',selectedTargetType:'pokemon',targetPokemonId:c.pokemonId,selectedRosterInstanceIds:[c.pokemonId],targetPlayerId:c.ownerId},options);if(block.excludedRosterInstanceIds.includes(c.pokemonId)){excluded.push(c);return false;}return true;});
 for(const [provider,choices,kind] of [['insurance-policy',insuranceChoices,'insurance'],['guardian-angel',guardianChoices,'guardian']]){
  const block=require('./'+provider).prevent(state,{actorPlayerId:roll.playerId,pokemonIds:participants.map(p=>p.pokemonId),sourceId,choices,now});if(block.pending)return {pending:block.pending,kind};
  participants=participants.filter(c=>{if(block.protectedIds.includes(c.pokemonId)){excluded.push(c);return false;}return true;});
 }
 const quotas=state.players.map(p=>({playerId:p.id,count:participants.filter(c=>c.ownerId===p.id).length})).filter(p=>p.count>0),baseSize=quotas.length?Math.min(...quotas.map(p=>p.count)):0;
 const pool=shuffle(participants.map(p=>p.pokemonId),draw),groups=quotas.map((p,i)=>({id:'group-'+i,pokemonIds:pool.slice(i*baseSize,(i+1)*baseSize)}));
 const recipientOrder=shuffle(quotas.filter(p=>p.playerId!==roll.playerId).map(p=>p.playerId),draw),extras=[];let offset=groups.length*baseSize;
 for(const p of quotas){extras.push({playerId:p.playerId,pokemonIds:pool.slice(offset,offset+p.count-baseSize)});offset+=p.count-baseSize;}
 const equal=require('node:util').isDeepStrictEqual;
 return {participants,excluded,quotas,baseSize,groups,extras,recipientOrder,protectionChanges:state.lingeringStatuses.filter(s=>!equal(s,original.lingeringStatuses?.find(old=>old.id===s.id))).map(after=>({id:after.id,before:structuredClone(original.lingeringStatuses.find(s=>s.id===after.id)),after})),createdAt:now};
}
function apply(game,roll,selected,now,{roulettePlan:plan,rouletteGroup,sourceId=roll.id}={}){
 if(!supported(roll)||!plan)throw Error('A saved Roster Roulette plan is required.');
 const actor=plan.quotas.some(q=>q.playerId===roll.playerId),chosen=actor?plan.groups.find(g=>g.id===rouletteGroup):null;
 if(actor&&!chosen)throw Error('Choose one of the saved groups.');
 const groups=plan.groups.filter(g=>g!==chosen),allocation=[];
 if(chosen)for(const pokemonId of chosen.pokemonIds)allocation.push({playerId:roll.playerId,pokemonId});
 plan.recipientOrder.forEach((playerId,i)=>{for(const pokemonId of groups[i].pokemonIds)allocation.push({playerId,pokemonId});});
 for(const extra of plan.extras)for(const pokemonId of extra.pokemonIds)allocation.push({playerId:extra.playerId,pokemonId});
 if(new Set(allocation.map(r=>r.pokemonId)).size!==plan.participants.length||allocation.length!==plan.participants.length||plan.quotas.some(q=>allocation.filter(r=>r.playerId===q.playerId).length!==q.count))throw Error('The saved allocation does not conserve contributions.');
 const result=require('./victory-road-chairs').commitAllocation(game,roll,selected,now,{chairsPlan:{...plan,allocation},sourceId,label:'Roster Roulette'});result.patch.roulette={allocation,groupId:chosen?.id||null};return result;
}
module.exports = { supported, source, prepare, apply, candidates:transfers.candidates };
