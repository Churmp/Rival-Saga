'use strict';
const {randomUUID}=require('node:crypto'),equal=require('node:util').isDeepStrictEqual;
const mastery=require('./victory-road-mastery');
const jailbreak=require('./victory-road-jailbreak');
const recovery=require('./victory-road-full-recovery');
const ceasefire=require('./victory-road-ceasefire');
const restriction=require('./victory-road-restriction-order');
const smog=require('./victory-road-smog');
const newTricks=require('./victory-road-new-tricks');
const loadout=require('./victory-road-loadout');
const rebrand=require('./victory-road-rebrand');
const embargo=require('./victory-road-total-embargo');
const noEscape=require('./victory-road-no-escape');
const downgrade=require('./victory-road-downgrade');
const incinerate=require('./victory-road-incinerate');
const seizure=require('./victory-road-asset-seizure');
const supported=roll=>require('./victory-road-class-access').supported(roll)||require("./victory-road-great-reset").supported(roll)||require("./victory-road-migration").supported(roll)||require('./victory-road-perk-shuffle').supported(roll)||require('./black-market-crash').supported(roll)||require('./victory-road-class-shuffle').supported(roll)||require('./victory-road-new-world-order').supported(roll)||roll?.gateId==='risk'&&roll.riskMode!=='draft'||require('./victory-road-bluntmons').supported(roll)||require("./victory-road-format").supported(roll)||require('./pandaemonium-source').supported(roll)||require('./victory-road-waiver').supported(roll)||require('./victory-road-roster-roulette').supported(roll)||require('./victory-road-chairs').supported(roll)||require('./victory-road-loan-shark').supported(roll)||require('./victory-road-takeover').supported(roll)||require('./victory-road-end-road').supported(roll)||require('./victory-road-forced-trade').supported(roll)||require('./victory-road-promotion').supported(roll)||roll?.gateId==='identity'&&roll.sliceId==='perk-ascension'||loadout.supported(roll)||rebrand.supported(roll)||embargo.supported(roll)||noEscape.supported(roll)||newTricks.supported(roll)||seizure.supported(roll)||incinerate.supported(roll)||downgrade.supported(roll)||smog.supported(roll)||roll?.gateId==='control'&&roll.sliceId==='restriction-order'||roll?.gateId==='sanctuary'&&roll.sliceId==='ceasefire'||roll?.gateId==='sanctuary'&&roll.sliceId==='full-recovery'||roll?.gateId==='sanctuary'&&roll.sliceId==='jailbreak'||roll?.gateId==='sanctuary'&&['safe-haven','protective-custody'].includes(roll.sliceId)||mastery.supported(roll)||roll?.gateId==='training'&&['action-replay','lake-of-rage','battle-certification','ace-pass','intensive-training','power-level','rare-candy-xl'].includes(roll.sliceId);
function candidates(state,playerId,sliceId,gateId) {
 if(sliceId==="the-great-reset")return require("./victory-road-great-reset").candidates(state,playerId);
 if(sliceId==="migration")return [];
 if(gateId==='risk'&&sliceId==='tax-season')return require('./victory-road-tax-season').candidates(state,playerId);
 if(gateId==='risk'&&sliceId==='all-in')return require('./victory-road-all-in').candidates(state,playerId);
 if(gateId==='risk'&&sliceId==='bounty-hunter')return require('./victory-road-risk-challenges').candidates(state,playerId);
 if(gateId==='risk'&&require('./victory-road-risk-contracts').types.includes(sliceId))return require('./victory-road-risk-contracts').candidates(state,sliceId);
 if(gateId==='risk')return sliceId==='blood-price'?require('./victory-road-dna-splice').candidates(state,playerId):[];
 if(gateId==='format'&&['almost-any-ability','inheritance'].includes(sliceId))return [];
 if(['bluntmons','monotype','type-clause'].includes(sliceId))return require('./victory-road-bluntmons').candidates(state,playerId);
 if(["stabmons","alphabet-cup"].includes(sliceId))return [];
 if(['pandaemonium','black-market-crash'].includes(sliceId))return [];
 if(sliceId==='waiver-claim')return require('./victory-road-waiver').candidates(state,playerId);
 if(sliceId==='musical-chairs')return require('./victory-road-chairs').candidates(state);
 if(sliceId==='loan-shark')return require('./victory-road-loan-shark').candidates(state,playerId);
 if(sliceId==='hostile-takeover')return require('./victory-road-takeover').candidates(state,playerId);
 if(sliceId==='end-of-the-road')return require('./victory-road-end-road').candidates(state,playerId);
 if(['classy','dual-citizenship'].includes(sliceId))return require('./victory-road-class-access').candidates(state,playerId,sliceId);
 if(sliceId==='promotion')return require('./victory-road-promotion').candidates(state,playerId);
 if(sliceId==='perk-ascension')return require('./perk-acquisition').createEngine().ascensionCandidates(state,playerId).map(r=>({key:r.key,name:r.name,tier:r.tier}));
 if(sliceId===loadout.sliceId||sliceId==='perk-rebrand')return loadout.candidates(state,sliceId==='perk-rebrand');
 if(sliceId===rebrand.sliceId)return rebrand.candidates(state,playerId);
 if(sliceId===embargo.sliceId)return embargo.candidates(state,playerId);
 if(sliceId===noEscape.sliceId)return noEscape.candidates(state,playerId);
 if(sliceId===seizure.sliceId)return seizure.candidates(state,playerId);
 if(sliceId==='perk-shuffle')return require('./victory-road-perk-shuffle').candidates(state);
 if(['class-shuffle','identity-crisis'].includes(sliceId))return require('./victory-road-class-shuffle').candidates(state);
 if(sliceId==='new-world-order')return require('./victory-road-new-world-order').candidates(state,playerId);
 if(sliceId===incinerate.sliceId)return incinerate.candidates(state,playerId);
 if(['wicked-blow','surging-strikes'].includes(sliceId))return downgrade.candidates(state,playerId,sliceId);
 if(sliceId===smog.sliceId)return smog.candidates(state,playerId);
 if(sliceId==='restriction-order')return restriction.candidates(state);
 if(sliceId==='ceasefire')return [];
 if(sliceId==='full-recovery')return recovery.summary(state,playerId);
 if(sliceId==='jailbreak')return jailbreak.bannedSpecies(state);
 if(['safe-haven','protective-custody'].includes(sliceId))return require('./victory-road-safe-haven').candidates(state,playerId);
 if(['move-injection','almost-any-ability','inheritance','experimentation','move-draft','ability-draft','stab-technique','dna-splice','tera-crown','masterpiece'].includes(sliceId))return mastery.candidates(state,playerId,sliceId);
 const gain=sliceId==='power-level'?require('./victory-road-power-level').gains(state,playerId):()=>sliceId==='rare-candy-xl'?10:0;
 return (state.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&p.rosterType==='Active'&&p.status==='Active'&&!p.rental&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status).map(p=>({pokemonId:p.id,name:p.name,levels:gain(p),moves:['action-replay','intensive-training'].includes(sliceId)?require('./frontier-training-commands').options(state,p,{id:'day-care',reward:'tm'}).map(m=>m.name):[]})).filter(p=>sliceId!=='power-level'||p.levels>0).filter(p=>!['action-replay','intensive-training'].includes(sliceId)||p.moves.length>=(sliceId==='intensive-training'?2:1));
}
function apply(game,roll,choices,now) {
 if(require('./victory-road-class-access').supported(roll))return require('./victory-road-class-access').apply(game,roll,choices,now);
 if(roll.gateId==='risk')return require('./victory-road-risk').apply(game,roll,choices,now);
 if(require("./victory-road-format").supported(roll))return require("./victory-road-format").apply(game,roll,choices,now);
 if(require('./victory-road-promotion').supported(roll))return require('./victory-road-promotion').apply(game,roll,choices,now);
 if(loadout.supported(roll))return loadout.apply(game,roll,choices,now);
 if(rebrand.supported(roll))return rebrand.apply(game,roll,choices,now);
 if(embargo.supported(roll))return embargo.apply(game,roll,choices,now);
 if(noEscape.supported(roll))return noEscape.apply(game,roll,choices,now);
 if(newTricks.supported(roll))return newTricks.apply(game,roll,choices,now);
 if(seizure.supported(roll))return seizure.apply(game,roll,choices,now);
 if(incinerate.supported(roll))return incinerate.apply(game,roll,choices,now);
 if(downgrade.supported(roll))return downgrade.apply(game,roll,choices,now);
 if(smog.supported(roll))return smog.apply(game,roll,choices,now);
 if(roll.gateId==='control'&&roll.sliceId==='restriction-order')return restriction.apply(game,roll,choices,now);
 if(roll.gateId==='sanctuary'&&roll.sliceId==='ceasefire')return ceasefire.apply(game,roll,choices,now);
 if(roll.gateId==='sanctuary'&&roll.sliceId==='full-recovery')return recovery.apply(game,roll,choices,now);
 if(roll.gateId==='sanctuary'&&roll.sliceId==='jailbreak')return jailbreak.apply(game,roll,choices,now);
 if(roll.gateId==='sanctuary'&&['safe-haven','protective-custody'].includes(roll.sliceId))return require('./victory-road-safe-haven').apply(game,roll,choices,now);
 if(mastery.supported(roll))return mastery.apply(game,roll,choices,now);
 const count=roll.sliceId==='action-replay'?3:['battle-certification','ace-pass','power-level','rare-candy-xl'].includes(roll.sliceId)?1:2;
 if(!Array.isArray(choices)||choices.length!==count)throw Error(`Choose all ${count} reward applications.`);
 const legal=candidates(game.state,roll.playerId,roll.sliceId);
 for(const choice of choices){const row=legal.find(p=>p.pokemonId===choice?.pokemonId);if(!row||Object.keys(choice).some(k=>!['pokemonId','move'].includes(k))||(['action-replay','intensive-training'].includes(roll.sliceId)&&!row.moves.includes(choice.move)))throw Error('Choose an available owned Pokémon and a legal learnable TM.');}
 if(roll.sliceId==='intensive-training'&&(choices[0].pokemonId!==choices[1].pokemonId||choices[0].move===choices[1].move))throw Error('Choose two different legal TMs for the same Pokémon.');
 const ids=new Set(choices.map(c=>c.pokemonId)),before=game.state.pokemonRecords.filter(p=>ids.has(p.id)).map(p=>structuredClone(p));
 const beforeStatuses=structuredClone((game.state.lingeringStatuses||[]).filter(s=>ids.has(s.targetPokemonId)));
 const state={...game.state,pokemonRecords:game.state.pokemonRecords.map(p=>ids.has(p.id)?structuredClone(p):p),lingeringStatuses:structuredClone(game.state.lingeringStatuses||[])};
 for(const choice of choices){
  const pokemon=state.pokemonRecords.find(p=>p.id===choice.pokemonId);
  if(['power-level','rare-candy-xl'].includes(roll.sliceId)){
   const amount=legal.find(p=>p.pokemonId===pokemon.id).levels;
   (pokemon.effectBuffs||=[]).push({id:randomUUID(),type:'levelBonus',amount,label:`+${amount} Levels`,status:'active',sourceType:'victory-road',sourceEffectId:roll.id,sourceName:roll.sliceId==='power-level'?'Power Level':'Rare Candy XL',clearable:true,duration:'permanent',series:state.series,gym:state.gym,createdAt:now});
  }else if(roll.sliceId==='ace-pass'){
   (pokemon.effectBuffs||=[]).push({id:randomUUID(),status:'active',type:'badgeWaiver',sourceType:'victory-road',sourceEffectId:roll.id,sourceName:'Ace Pass',clearable:true,duration:'timed',durationGyms:2,expiresAtPhase:'battle-results',series:state.series,gym:state.gym,createdAt:now,label:'Ace Pass: no Badge requirement'});
  }else if(roll.sliceId==='battle-certification'){
   (pokemon.effectBuffs||=[]).push({id:randomUUID(),status:'active',sourceType:'victory-road',sourceEffectId:roll.id,sourceName:'Battle Certification',clearable:true,duration:'permanent',series:state.series,gym:state.gym,createdAt:now,type:'badgeReduction',amount:1,label:'Battle Certification: −1 Badge requirement'});
  }else if(roll.sliceId==='lake-of-rage'){
   const result=require('./token-control-effects').resolveRageCandyBar(state,{targetPokemonId:pokemon.id,requiredOwnerPlayerId:roll.playerId,actorPlayerId:roll.playerId,sourceEffectId:roll.id,sourceTokenName:'Lake of Rage'},{series:state.series,gym:state.gym,phase:'battle-results',seriesOrder:state.seriesOrder||[],now,makeId:()=>randomUUID()});
   if(result.result!=='resolved')throw Error(result.reason);
  }else{
   const common={status:'active',sourceType:'victory-road',sourceEffectId:roll.id,sourceName:roll.sliceId==='intensive-training'?'Intensive Training':'Action Replay',clearable:true,duration:'permanent',series:state.series,gym:state.gym,createdAt:now};
   const intensive=roll.sliceId==='intensive-training';
   pokemon.effectBuffs||=[];if(!intensive||choice===choices[0])pokemon.effectBuffs.push({id:randomUUID(),...common,type:'levelBonus',amount:intensive?5:3,label:intensive?'+5 Levels':'+3 Levels'});
   pokemon.effectBuffs.push({id:randomUUID(),...common,type:'moveGrant',mode:'specific-moves',moveNames:[choice.move],pokemonRecordId:pokemon.id,sourceLabel:common.sourceName,label:`${common.sourceName}: ${choice.move}`});
  }
 }
 return {state,patch:{before,after:state.pokemonRecords.filter(p=>ids.has(p.id)).map(p=>structuredClone(p)),beforeStatuses,afterStatuses:structuredClone(state.lingeringStatuses.filter(s=>ids.has(s.targetPokemonId)))}};
}
function reason(state,patch){
 if(patch.classAccess)return require('./victory-road-class-access').reason(state,patch);
 if(patch.advancePayment){const why=require('./advance-payment').reason(state,patch);if(why)return why;}
 if(patch.riskChallenge){const why=require('./victory-road-risk-challenges').reason(state,patch);if(why)return why;}
 if(patch.riskContract){const why=require('./victory-road-risk-contracts').reason(state,patch);if(why)return why;}
 if(patch.riskCash)return require('./victory-road-risk').reason(state,patch);
 if(patch.format)return require("./victory-road-format").reason(state,patch);
 if(patch.promotion)return require('./victory-road-promotion').reason(state,patch);
 if(patch.smog)return smog.reason(state,patch);
 if(patch.restrictionOrder)return restriction.reason(state,patch);
 if(patch.ceasefire)return ceasefire.reason(state,patch);
 if(patch.fullRecovery)return recovery.reason(state,patch);
 if(patch.jailbreak)return jailbreak.reason(state,patch);
 if(patch.payment&&state.players.find(p=>p.id===patch.payment.playerId)?.balance!==patch.payment.after)return 'Reverse later balance changes before refunding this reward.';
 return patch.after.some(p=>!equal(state.pokemonRecords?.find(r=>r.id===p.id),p))||!equal((state.lingeringStatuses||[]).filter(s=>patch.after.some(p=>p.id===s.targetPokemonId)),patch.afterStatuses)?'Reverse later changes to the trained Pokémon or their effects first.':'';
}
function reverse(state,patch){
 if(patch.classAccess)return require('./victory-road-class-access').reverse(state,patch);
 if(patch.advancePayment)return require('./advance-payment').reverse(state,patch);
 if(patch.riskChallenge)return require('./victory-road-risk-challenges').reverse(state,patch);
 if(patch.riskContract){const c=patch.riskContract;state={...state,lingeringStatuses:(state.lingeringStatuses||[]).filter(s=>s.id!==c.status.id),players:state.players.map(p=>c.badge?.playerId===p.id?{...p,badgePoints:c.badge.before}:p)};}
 if(patch.riskCash)return require('./victory-road-risk').reverse(state,patch);
 if(patch.format)return require("./victory-road-format").reverse(state,patch);
 if(patch.promotion)return require('./victory-road-promotion').reverse(state,patch);
 if(patch.smog)return smog.reverse(state,patch);
 if(patch.restrictionOrder)return restriction.reverse(state,patch);
 if(patch.ceasefire)return ceasefire.reverse(state,patch);
 if(patch.fullRecovery)return recovery.reverse(state,patch);
 if(patch.jailbreak)return jailbreak.reverse(state,patch);
 const ids=new Set(patch.before.map(p=>p.id));return {...state,pokemonRecords:state.pokemonRecords.map(p=>ids.has(p.id)?structuredClone(patch.before.find(r=>r.id===p.id)):p),lingeringStatuses:[...(state.lingeringStatuses||[]).filter(s=>!ids.has(s.targetPokemonId)),...structuredClone(patch.beforeStatuses)]};
}
function snapshotConflict(game,next,options={}){
 const riskConflict=require('./victory-road-risk').snapshotConflict(game,next);if(riskConflict)return riskConflict;
 const formatConflict=require("./victory-road-format").snapshotConflict(game,next,options);if(formatConflict)return formatConflict;
 const promoted=require('./victory-road-promotion').snapshotConflict(game,next,options);if(promoted)return promoted;
 const restricted=restriction.snapshotConflict(game,next,options);if(restricted)return restricted;
 const ceasefireConflict=ceasefire.snapshotConflict(game,next,options);if(ceasefireConflict)return ceasefireConflict;
 const recovered=recovery.snapshotConflict(game,next);if(recovered)return recovered;
 const conflict=jailbreak.snapshotConflict(game,next);if(conflict)return conflict;
 const grants=(game.victoryRoad?.grants||[]).filter(g=>g.trainingPatch&&!g.reversedAt);if(!grants.length)return '';
 const paid=new Set(grants.filter(g=>g.trainingPatch.payment).map(g=>g.playerId));
 for(const id of paid){
   if(!require('./victory-road-ledger').paymentBalanceAllowed(game,next,id,options))return 'Paid Victory Road rewards require authoritative balance commands.';
 }
 const pokemonIds=new Set(grants.flatMap(g=>g.trainingPatch.after.map(p=>p.id)));
 const statusIds=new Set(grants.flatMap(g=>g.trainingPatch.afterStatuses.map(s=>s.id)));
 const view=s=>({pokemon:(s.pokemonRecords||[]).filter(p=>pokemonIds.has(p.id)).map(p=>({id:p.id,effectBuffs:p.effectBuffs||[]})),statuses:(s.lingeringStatuses||[]).filter(s=>statusIds.has(s.id))});
 // A Referee reversal restores the exact pre-effect development, which can
 // differ from both the current buffs and the original Victory Road grant.
 const before=options.refereeUndo?.changes?.find(change=>change.key==='pokemonRecords'&&change.existed)?.before;
 const expected=before?{...game.state,pokemonRecords:before}:game.state;
 return equal(view(expected),view(next))?'':'Victory Road development must use authoritative gameplay commands.';
}
module.exports={supported,candidates,apply,reason,reverse,snapshotConflict};
