'use strict';
const equal=require('node:util').isDeepStrictEqual,engine=require('./versions/next-action-phase/implementation/route-encounter-engine');
const supported=r=>r?.gateId==='discovery'&&['survey-team','uncharted-territory','deep-expedition'].includes(r.sliceId);
const series=s=>s.v2?.routeEncounterBySeriesId?.[s.series];
const known=(route,id)=>new Set([...(route.publicDiscoveryResidentIds||[]),...(route.privateKnowledgeByPlayerId?.[id]||[])]);
function routes(state,playerId){return (series(state)?.routes||[]).filter(r=>r.residents?.length).map(r=>({routeId:r.routeId,routeNumber:r.routeNumber,hidden:r.residents.filter(p=>!known(r,playerId).has(p.residentId)).length}));}
function replace(state,routeSeries){return {...state,v2:{...state.v2,routeEncounterBySeriesId:{...state.v2.routeEncounterBySeriesId,[state.series]:routeSeries}}};}
function reveal(state,roll,choices,now){
 if(!Array.isArray(choices)||choices.length!==1||Object.keys(choices[0]||{}).some(k=>k!=='routeId'))throw Error('Choose one Route.');
 if(roll.sliceId==='deep-expedition'&&!require('./victory-road-route-choices').routes(state,roll.playerId).some(r=>r.routeId===choices[0].routeId))throw Error('Choose an accessible Route.');
 const source=series(state),route=source?.routes.find(r=>r.routeId===choices[0].routeId&&r.residents.length);if(!route)throw Error('Choose an available Route.');
 if(roll.discovery&&roll.discovery.routeId!==route.routeId)throw Error('Restore the saved Route choice; this reveal is already known.');
 const hidden=route.residents.filter(p=>!known(route,roll.playerId).has(p.residentId));
 let ids=roll.discovery?.residentIds;
 if(!ids){
  const pool=[...hidden];if(roll.sliceId==='uncharted-territory')for(let i=pool.length-1;i>0;i--){const j=require('node:crypto').randomInt(i+1);[pool[i],pool[j]]=[pool[j],pool[i]];}
  ids=(roll.sliceId==='deep-expedition'?route.residents.filter(p=>p.permanent!==false&&!require('./pokemon-acquisition-rules').isBattleOnly(p.displayName||p.speciesId)):roll.sliceId==='survey-team'?pool:pool.length?pool.slice(0,5):route.residents).map(p=>p.residentId);
 }
 if(ids.some(id=>!route.residents.some(p=>p.residentId===id)))throw Error('The saved Route population changed.');
 const before=structuredClone(route),after={...route,privateKnowledgeByPlayerId:{...route.privateKnowledgeByPlayerId,[roll.playerId]:[...new Set([...(route.privateKnowledgeByPlayerId?.[roll.playerId]||[]),...ids])].sort()}};
 const next=replace(state,{...source,revision:Number(source.revision||0)+1,routes:source.routes.map(r=>r.routeId===route.routeId?after:r)});
 return {state:next,discovery:{routeId:route.routeId,residentIds:ids},patch:{series:state.series,routeId:route.routeId,before,after:structuredClone(after)}};
}
function candidates(state,roll){const route=series(state)?.routes.find(r=>r.routeId===roll.discovery?.routeId);return (route?.residents||[]).filter(r=>roll.discovery.residentIds.includes(r.residentId)).map(r=>({residentId:r.residentId,name:r.displayName||r.name||r.speciesId}));}
function acquire(state,roll,choices,patch,now){
 if(!Array.isArray(choices)||choices.length!==1||Object.keys(choices[0]||{}).some(k=>k!=='residentId')||!candidates(state,roll).some(r=>r.residentId===choices[0].residentId))throw Error('Choose one of your saved revealed residents.');
 if(roll.sliceId==='deep-expedition'&&!require('./victory-road-route-choices').routes(state,roll.playerId).some(r=>r.routeId===roll.discovery.routeId))throw Error('This Route is no longer accessible.');
 if(state.series!==patch.series)throw Error('Return to the reward Series before confirming its encounter.');
 // Preserve intervening public discoveries and other Trainers' Route activity.
 // Undo removes this reward's private knowledge and acquisition, not their work.
 const currentRoute=series(state).routes.find(r=>r.routeId===patch.routeId),before=structuredClone(currentRoute);
 const original=new Set(patch.before.privateKnowledgeByPlayerId?.[roll.playerId]||[]);
 const added=new Set((patch.after.privateKnowledgeByPlayerId?.[roll.playerId]||[]).filter(id=>!original.has(id)));
 before.privateKnowledgeByPlayerId={...before.privateKnowledgeByPlayerId};
 const retained=(before.privateKnowledgeByPlayerId[roll.playerId]||[]).filter(id=>!added.has(id));
 if(retained.length||Object.hasOwn(patch.before.privateKnowledgeByPlayerId||{},roll.playerId))before.privateKnowledgeByPlayerId[roll.playerId]=retained;else delete before.privateKnowledgeByPlayerId[roll.playerId];
 const opened=engine.createRouteEncounterOpportunity(require('./route-repel-context')(state,series(state)),{routeId:roll.discovery.routeId,playerId:roll.playerId,kind:'victory-road-choice',source:{kind:'victory-road-choice',rollId:roll.id}});
 const drawn=engine.drawRouteEncounter(opened.state,{opportunityId:opened.opportunity.opportunityId,residentId:choices[0].residentId,ownedPokemon:[]});
 const acquisitionId=`vr-discovery:${roll.id}`,player=state.players.find(p=>p.id===roll.playerId);
 const pokemon=require('./versions/next-action-phase/implementation/route-pokemon-acquisition').createCanonicalRoutePokemonRecord({players:[player],pokemonRecords:[]},{playerId:roll.playerId,seriesId:state.series,routeNumber:drawn.result.routeNumber,result:drawn.result,acquisitionId,now}).pokemon;
 if((state.pokemonRecords||[]).some(p=>p.id===pokemon.id))throw Error('This encounter has already been acquired.');
 const finished=engine.finalizeRouteEncounterAcquisition(drawn.state,{resultId:drawn.result.resultId,acquisitionId,rosterPokemonId:pokemon.id});
 const next=replace(state,finished.state);next.pokemonRecords=[...(state.pokemonRecords||[]),pokemon];next.players=state.players.map(p=>p.id===player.id?{...p,pokemonIds:[...(p.pokemonIds||[]),pokemon.id],pokemon:[...(p.pokemon||[]),pokemon.name]}:p);
 if(require('./modifier-action-rules').active(next).some(row=>['type-bounty','discovery-bonus'].includes(row.modifierId)))next.moneyLedger=[...(next.moneyLedger||[])];
 const bounty=require('./modifier-acquisition-rewards').awardRosterEntry(next,next.players.find(p=>p.id===player.id),pokemon,acquisitionId,now);
 return {state:next,patch:{...patch,...(bounty.length?{bounty}:{}),before,after:structuredClone(finished.state.routes.find(r=>r.routeId===patch.routeId)),pokemon:structuredClone(pokemon)}};
}
function reason(state,patch){
 const childReason=require('./class-fighting-draw').reason({state},patch.fightingDraw,{payments:false});if(childReason)return childReason;
 const bountyReason=require('./modifier-acquisition-rewards').undoReason(state,patch.bounty);if(bountyReason)return bountyReason;
 if(state.series!==patch.series||!equal(series(state)?.routes.find(r=>r.routeId===patch.routeId),patch.after))return 'Reverse later changes to this Route before reversing its discovery reward.';
 if(patch.pokemon&&!equal(state.pokemonRecords?.find(p=>p.id===patch.pokemon.id),patch.pokemon))return 'Reverse later changes to the acquired Pokémon first.';
 if(patch.pokemon&&[state.teambuilder,state.battleTeams].some(v=>JSON.stringify(v||{}).includes(JSON.stringify(patch.pokemon.id))))return 'Remove the acquired Pokémon from team selections first.';
 return '';
}
function undo(state,patch){
 const source=series(state),next=replace(state,{...source,revision:Number(source.revision||0)+1,routes:source.routes.map(r=>r.routeId===patch.routeId?structuredClone(patch.before):r)});
 if(patch.pokemon){
  next.players=state.players.map(p=>p.id===patch.pokemon.trainerId?{...p}:p);
  require('./class-fighting-draw').reverse({state:next},patch.fightingDraw,{payments:false});
  require('./class-fighting-draw').reverse({state:next},patch.flockBonus,{payments:false});
  next.pokemonRecords=next.pokemonRecords.filter(p=>p.id!==patch.pokemon.id);
  next.players=next.players.map(p=>p.id===patch.pokemon.trainerId?{...p,pokemonIds:next.pokemonRecords.filter(r=>r.trainerId===p.id&&!['Released','Removed'].includes(r.status)).map(r=>r.id),pokemon:next.pokemonRecords.filter(r=>r.trainerId===p.id&&!['Released','Removed'].includes(r.status)).map(r=>r.name)}:p);
  require('./modifier-acquisition-rewards').reverse(next,patch.bounty);
 }
 return next;
}
module.exports={supported,routes,reveal,candidates,acquire,reason,undo};
