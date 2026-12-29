"use strict";
const {randomUUID}=require('node:crypto');
const inventory=require('./token-inventory-runtime');
function apply(game,nextSeries,now){
 const plan=require('./series-transition-preview.js').preview(game,nextSeries);
 if(plan.blockers.length)throw Error(plan.blockers.join(' '));
 const s=game.state,series=s.series,key=series+':G9';
 const cleanup=require('./series-transition-cleanup.js').apply(s,nextSeries,now);
 for(const p of s.pokemonRecords||[])if((p.effectBuffs||[]).some(e=>!['expired','removed'].includes(e.status)&&e.duration&&!['gym','series','permanent'].includes(e.duration)))throw Error('A Pokémon effect needs its Series-end duration resolver.');
 const choices=Object.fromEntries(s.players.map(p=>[p.id,s.seriesCarryoverChoices[series][p.id].pokemonIds]));
 for(const p of s.pokemonRecords||[]){
  for(const e of p.effectBuffs||[])if(['gym','series'].includes(e.duration)&&!['expired','removed'].includes(e.status)&&!e.persistsAcrossSeries){e.status='expired';e.expiredAt=now;e.expirationReason='Series ended';}
  if(p.seriesEvolutionLockSeriesId===series)for(const f of ['seriesEvolutionLockSpeciesId','seriesEvolutionLockSpeciesName','seriesEvolutionLockSeriesId','seriesEvolutionLockCreatedAt'])p[f]='';
  p.teamLocked=false;
  if(p.rental){p.status='Released';p.rosterType='Released';p.rosterStatus='released';}
 }
 const opening={series:nextSeries,gym:1,phase:'start',seriesOrder:[...(s.seriesOrder?.length?s.seriesOrder:[series]),nextSeries]};
 for(const p of s.players){
  p.badgePoints=0;p.badgePurchasesThisSeries=0;p.legacyTicketPurchasesThisSeries=0;
  p.inventory=(p.inventory||[]).filter(item=>item.tokenRuntimeState?.kind!=='temporaryCopy'||item.tokenRuntimeState.status!=='active');
  for(const item of p.inventory){
   const r=item.tokenRuntimeState;
   if(r?.kind!=='cooldown'||r.status!=='active'||r.persistsAcrossSeries)continue;
   // A restored Token still owes its matching phase, even across a region change.
   if(inventory.PHASE_ORDER.includes(r.anchorPhase)&&!inventory.phaseAnchorReached(r,opening))continue;
   r.status='expired';r.completedAt=now;
  }
 }
 const next=require('./series-transition-roster.js').apply(s,{nextSeries,choices,now});
 const archived=new Set(next.seriesRosterTransitions[series].archivedIds);
 for(const player of next.players){
   const owned=next.classStateByPlayerId?.[player.id];
   if(player.trainerClass!=='Youngster'||owned?.className!=='Youngster'||!player.trainerClassInstanceId||
      owned.instanceId!==player.trainerClassInstanceId||!archived.has(owned.partnerPokemonId))continue;
   owned.departedPartnerPokemonId=owned.partnerPokemonId;
   delete owned.partnerPokemonId;
 }
 (game.seriesDraftArchives||={})[series]={teambuilder:structuredClone(s.teambuilder||{}),archivedAt:now};
 next.teambuilder={};
 for(const entry of next.phaseState?.[key]?.phaseHistory||[])if(!entry.completedAt)entry.completedAt=now;
 next.seriesOrder=opening.seriesOrder;
 next.series=nextSeries;next.gym=1;next.currentPhase='start';next.phase='start';next.battleLogView={series:nextSeries,gym:1};
 (next.phaseState||={})[nextSeries+':G1']={series:nextSeries,gym:1,currentPhase:'start',flowState:'preGym',phaseHistory:[{series:nextSeries,gym:1,phase:'start',enteredAt:now,completedAt:null}]};
 require('./series-starter').stage(next);
 next.seriesRosterTransitions[series].expiredEffects=plan.temporaryEffectIds;
 next.seriesRosterTransitions[series].cleanup=cleanup;
 (next.log||=[]).unshift({id:randomUUID(),action:'phase',category:'series',type:'series-transition',series:nextSeries,gym:1,timestamp:now,item:'Completed '+series+' carryover and began '+nextSeries,undoable:false});
 require('./victory-road-city').bindNextSeries(next,series,nextSeries);
 require('./victory-road-ceasefire').bindNextSeries(next,series,nextSeries);
 game.state=next;
 require('./victory-road-identity-crisis').activate(game,now);
 require('./insurance-fraud').activateScheduledEffects(s,next,{},now);
 require('./referee-teleport.js').bindNextSeries(game,series,nextSeries);
 require('./referee-teleport.js').settle(game,{log:[]},now);
}
module.exports={apply};
