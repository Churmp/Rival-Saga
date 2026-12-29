'use strict';
const {randomUUID}=require('node:crypto'),equal=require('node:util').isDeepStrictEqual;
function apply(game,roll,choices,now){
 if(!roll.sliceAcceptedAt||!['cash','reward'].includes(roll.riskMode))throw Error('Commit your Risk choice first.');
 const state=game.state,p=state.players.find(p=>p.id===roll.playerId);
 if(roll.riskMode==='cash'){
  const income=require('./cash-income').quote(state,p.id,6000);
  if(!Array.isArray(choices)||choices.length||!Number.isSafeInteger(p.balance)||!Number.isSafeInteger(p.balance+6000))throw Error('Confirm Cash Out without additional choices.');
  const ledger={id:'risk-cash:'+roll.id,playerId:p.id,...income,direction:'earn',sourceType:'victory-road',sourceLabel:'Cash Out',sourceEffectId:roll.id,series:state.series,gym:state.gym,timestamp:now,balanceBefore:p.balance,balanceAfter:p.balance+income.amount};
  return {state:{...state,moneyLedger:[ledger,...(state.moneyLedger||[])]},patch:{riskCash:ledger,payment:{playerId:p.id,before:p.balance,after:p.balance+income.amount},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
 }
 if(roll.sliceId==='advance-payment'){if(!Array.isArray(choices)||choices.length)throw Error('Confirm Advance Payment without targets.');return require('./advance-payment').award(state,roll,now);}
 if(require('./victory-road-risk-challenges').types.includes(roll.sliceId))return require('./victory-road-risk-challenges').apply(game,roll,choices,now);
 if(require('./victory-road-risk-contracts').types.includes(roll.sliceId))return require('./victory-road-risk-contracts').apply(game,roll,choices,now);
 if(roll.sliceId!=='blood-price'||choices?.length!==1)throw Error('This Risk reward is not ready.');
 const c=choices[0],rows=require('./victory-road-dna-splice').candidates(state,p.id,Date.parse(now)),donorRow=rows.find(r=>r.pokemonId===c?.donorId);
 if(!c||Object.keys(c).some(k=>!['donorId','pokemonId','kind','trait'].includes(k))||c.donorId===c.pokemonId||!donorRow?.donorEligible||!rows.some(r=>r.pokemonId===c.pokemonId)||!['move','ability'].includes(c.kind)||!donorRow[c.kind==='move'?'moves':'abilities'].includes(c.trait))throw Error('Choose two different owned Pokémon and one active donor trait.');
 const ids=new Set([c.donorId,c.pokemonId]),before=structuredClone(state.pokemonRecords.filter(r=>ids.has(r.id))),next={...state,pokemonRecords:state.pokemonRecords.map(r=>ids.has(r.id)?structuredClone(r):r)},donor=next.pokemonRecords.find(r=>r.id===c.donorId),target=next.pokemonRecords.find(r=>r.id===c.pokemonId);
 (target.effectBuffs||=[]).push({id:randomUUID(),duration:'permanent',status:'active',clearable:true,sourceType:'victory-road',sourceName:'Blood Price',sourceEffectId:roll.id,donorId:donor.id,createdAt:now,series:state.series,gym:state.gym,...(c.kind==='move'?{type:'moveGrant',mode:'specific-moves',moveNames:[c.trait],pokemonRecordId:target.id,sourceLabel:'Blood Price'}:{type:'abilityGrant',abilityName:c.trait})});
 Object.assign(donor,{status:'Released',rosterType:'Released',rosterStatus:'released',unrecoverable:true,releaseReason:'Blood Price',releasedSeries:state.series,releasedGym:state.gym,releasedAt:now});
 for(const pokemon of [donor,target])(pokemon.log||=[]).unshift({id:randomUUID(),action:'Blood Price',notes:pokemon===donor?'Permanently sacrificed; cannot be restored.':'Permanently gained '+c.trait+'.',series:state.series,gym:state.gym,timestamp:now});
 const statuses=structuredClone((state.lingeringStatuses||[]).filter(s=>ids.has(s.targetPokemonId)));
 return {state:next,releasedPokemonId:donor.id,patch:{before,after:structuredClone(next.pokemonRecords.filter(r=>ids.has(r.id))),beforeStatuses:statuses,afterStatuses:structuredClone(statuses),rosterPlayerId:p.id}};
}
function reason(state,patch){return state.players.find(p=>p.id===patch.payment.playerId)?.balance!==patch.payment.after||!equal(state.moneyLedger?.find(r=>r.id===patch.riskCash.id),patch.riskCash)?'Undo later Cash Out balance or ledger changes first.':'';}
function reverse(state,patch){return {...state,moneyLedger:(state.moneyLedger||[]).filter(r=>r.id!==patch.riskCash.id)};}
function snapshotConflict(game,next){
 const advance=require('./advance-payment').snapshotConflict(game,next);if(advance)return advance;
 const allIn=require("./victory-road-all-in-command").snapshotConflict(game,next);if(allIn)return allIn;
 const challenge=require('./victory-road-risk-challenges').snapshotConflict(game,next);if(challenge)return challenge;
 const contract=require('./victory-road-risk-contracts').snapshotConflict(game,next);if(contract)return contract;
 const releases=s=>(s.pokemonRecords||[]).filter(r=>r.releaseReason==='Blood Price').map(r=>({id:r.id,status:r.status,rosterType:r.rosterType,unrecoverable:r.unrecoverable}));
 const cash=s=>(s.moneyLedger||[]).filter(r=>r.sourceLabel==='Cash Out');
 return equal(releases(game.state),releases(next))&&equal(cash(game.state),cash(next))?'':'Blood Price releases and Cash Out require authoritative commands.';
}
module.exports={apply,reason,reverse,snapshotConflict};
