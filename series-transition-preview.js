"use strict";
// Read-only planning: no randomness, state mutation, persistence or phase change.
const roster=require('./series-transition-roster.js');
const regions=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
function preview(game,nextSeries){
 const s=structuredClone(game.state||{}),blockers=[],players=s.players||[],order=s.seriesOrder?.length?s.seriesOrder:[s.series];
 const cleanup=require('./series-transition-cleanup.js').apply(s,nextSeries,'preview');
 if(Number(s.gym)!==9||require('./provisional-declaration-runtime.js').phaseFor(s)!=='shop'||s.phaseState?.[s.series+':G9']?.flowState!=='endGym')blockers.push('Close final Shopping.');
 if(!s.seriesSettlements?.[s.series])blockers.push('Settle Series Saga Points.');
 if(players.some(p=>require('./class-starter-trial-reward').recipients(game.state,p.id,true).length))blockers.push('Finish Partner Bond rewards.');
 if(players.some(p=>require('./class-youngster-reward').view(game,p.id)?.recipients.some(mon=>mon.moves.length)))blockers.push('Finish Role Model rewards.');
 if(players.some(p=>require('./class-starter-trial-reward').recipients(game.state,p.id).length))blockers.push('Finish Starter Trial rewards.');
 if(players.some(p=>require('./class-starter-trial-reward').recipients(game.state,p.id,'dragon-trial').length))blockers.push('Finish Dragon Trial rewards.');
 if(!regions.includes(nextSeries)||order.includes(nextSeries))blockers.push('Choose an unplayed Series.');
 if(order.at(-1)!==s.series||new Set(order).size!==order.length||order.some(r=>!regions.includes(r)))blockers.push('Resolve invalid Series history.');
 blockers.push(...require('./action-operation-readiness.js').seriesTransitionBlockReasons(s));
 const payoutBlock = require('./post-payout-boundary').pendingReason(game);
 if(payoutBlock)blockers.push(payoutBlock);
 const choices=Object.fromEntries(players.map(p=>[p.id,s.seriesCarryoverChoices?.[s.series]?.[p.id]?.pokemonIds]));
 try{roster.validateChoices(s,choices);}catch(error){blockers.push(error.message);}
 if(require('./provisional-declaration-runtime.js').blockingActivity(s)||require('./provisional-declaration-runtime.js').actionDecisionContext(s).operation)blockers.push('Finish pending gameplay operations.');
 if((s.postPayoutProcedures||[]).some(p=>p.series===s.series&&!['completed','resolved','cancelled','undone'].includes(p.status)))blockers.push('Finish outgoing post-payout procedures.');
 const result=(s.gymResults||[]).find(r=>r.series===s.series&&Number(r.gym)===9&&!r.undone);
 if(result?.paymentId||(game.victoryRoad?.entitlements||[]).some(r=>r.resultId===result?.id)) {
  const rewardBlock=require('./post-payout-boundary').shopReason(game);if(rewardBlock)blockers.push(rewardBlock);
 }
 for(const p of players){const rolls=(game.victoryRoad?.rolls||[]).filter(r=>r.series===s.series&&Number(r.gym)===9&&r.playerId===p.id&&r.resultId===result?.id);const forfeited=(game.victoryRoad?.entitlements||[]).some(r=>r.resultId===result?.id&&r.playerId===p.id&&require('./victory-road-entitlements').validForfeiture(game,r));if((!rolls.length&&!forfeited)||rolls.some(r=>!require('./victory-road-entitlements').complete(r)))blockers.push('Finish Gym 9 Victory Road for '+(p.name||p.id)+'.');}
 const unresolvedEffects=(s.lingeringStatuses||[]).filter(e=>e.status==='active' &&
  !require('./series-transition-cleanup').scheduledEffect(e) &&
  !(e.type==='arena-trap'&&e.sourceType==='victory-road'&&e.payload?.allIn&&e.persistsAcrossSeries) && !['substitute-attached','victory-road-headstart','victory-road-game-master','victory-road-fast-track','victory-road-safe-haven','victory-road-protective-custody', 'victory-road-insurance-policy', 'victory-road-guardian-angel','victory-road-witness-protection','victory-road-jailbreak'].includes(e.type) && !(['devil-s-contract','no-insurance','bounty-hunter','ironman-contract','advance-payment'].includes(e.type)&&e.sourceType==='victory-road'&&e.persistsAcrossSeries) && !(e.type==='embargo'&&e.sourceType==='victory-road'&&e.payload?.totalEmbargo&&e.persistsAcrossSeries) && !(e.type==='victory-road-no-escape'&&e.sourceType==='victory-road'&&e.payload?.noEscape&&e.persistsAcrossSeries) && !(e.type==='instance-restrict'&&e.sourceType==='victory-road'&&e.payload?.newTricks&&e.persistsAcrossSeries) && !(e.type==='restrict'&&['victory-road','momentum-wheel'].includes(e.sourceType)&&e.payload?.restrictionOrder&&e.persistsAcrossSeries) && !require('./temporary-delayed-rewards.js').managedStatus(s,e)).map(e=>e.id);
 if(unresolvedEffects.length)blockers.push('Active lingering effects need their Series-end cleanup resolvers.');
 if(Object.values(s.globalPokemonRules||{}).some(r=>r&&r.status&&r.status!=='Normal'))blockers.push('Global Pokémon rules need their Series-end cleanup resolver.');
 if((s.pokemonRecords||[]).some(p=>(p.effectBuffs||[]).some(e=>!['expired','removed'].includes(e.status)&&((e.duration&&!['gym','series','permanent'].includes(e.duration))||(e.expiresAt&&!e.duration)))))blockers.push('A Pokémon effect needs its Series-end duration resolver.');
 const commitments=(s.pokemonRecords||[]).filter(p=>p.reserved||p.breederStatus?.status||p.dragonDenStatus?.status||p.silphCoStatus?.status).map(p=>p.id);
 if(commitments.length)blockers.push('Resolve facility and reserved Pokémon commitments.');
 const trainers=players.map(p=>{const own=roster.candidates(s,p.id),selected=new Set(Array.isArray(choices[p.id])?choices[p.id]:[]);return {playerId:p.id,confirmed:require('./series-carryover-rules').valid(own,choices[p.id]),preserveIds:own.filter(r=>selected.has(r.id)).map(r=>r.id),archiveIds:own.filter(r=>!selected.has(r.id)).map(r=>r.id),existingLegacyIds:(s.pokemonRecords||[]).filter(r=>r.trainerId===p.id&&r.rosterType==='Legacy'&&!['Released','Removed'].includes(r.status)&&!r.rental).map(r=>r.id),resetFields:['badgePoints','badgePurchasesThisSeries','legacyTicketPurchasesThisSeries']};});
 const temporaryEffectIds=(s.pokemonRecords||[]).flatMap(p=>(p.effectBuffs||[]).filter(e=>['gym','series'].includes(e.duration)&&!['expired','removed'].includes(e.status)&&!e.persistsAcrossSeries).map(e=>({pokemonId:p.id,effectId:e.id})));
 return {fromSeries:s.series,nextSeries,cleanup,blockers,trainers,battleBoxCapacity:require('./series-carryover-rules').battleBoxCapacity(order.length),temporaryEffectIds,unresolvedEffectIds:unresolvedEffects,commitmentIds:commitments,draftArchiveRequired:Boolean(s.teambuilder),willMutate:false};
}
module.exports={preview};
