'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const timing=require('./provisional-declaration-runtime.js');
const seriesOrder=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
function key(s,playerId){return JSON.stringify([s.series,playerId]);}
function apply(game,playerId,now){
 const s=game.state,k=key(s,playerId);
 if(s.legacyBoxInitializations?.[k])throw Error('Battle Box is already initialized for this Series.');
 if(timing.phaseFor(s)!=='action'||timing.actionDecisionContext(s).operation||timing.activeDestinationCommit(timing.actionGymState(s))||timing.blockingActivity(s))throw Error('Initialize before starting an Action visit.');
 const own=(s.pokemonRecords||[]).filter(p=>p.trainerId===playerId);
 if(own.some(p=>p.legacyPool)||(s.actionServiceSessions||[]).some(v=>v.playerId===playerId&&v.series===s.series&&v.locationId==='legacy-access'))throw Error('Existing Legacy activity must be preserved; this is not a reshuffle.');
 const order=s.seriesOrder||seriesOrder,index=order.indexOf(s.series);if(index<0)throw Error('Unknown Series capacity.');
 const capacity=require('./series-carryover-rules').battleBoxCapacity(index);
 const eligible=own.filter(p=>p.rosterType==='Legacy'&&!['Released','Removed'].includes(p.status)&&!p.rental&&!p.reserved&&!p.teamLocked&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status);
 if(!eligible.length)throw Error('No eligible inactive Legacy Pokémon are available.');
 if(eligible.some(p=>!p.id||(s.pokemonRecords||[]).filter(q=>q.id===p.id).length!==1))throw Error('Legacy identities must be unique.');
 // Setup must not move a record that has been used in a current team draft.
 const ids=new Set(eligible.map(p=>p.id)),gymKey=require('./private-gameplay-delivery.js').gymKey(s);
 function referenced(value){if(!value||typeof value!=='object')return false;if(value.series&&value.gym&&(value.series!==s.series||Number(value.gym)!==Number(s.gym)))return false;return ids.has(value.pokemonRecordId)||ids.has(value.rosterInstanceId)||Object.values(value).some(referenced);}
 if([s.teambuilder,s.battleTeams?.[gymKey],game.serverLockedTeams?.[gymKey]].some(referenced))throw Error('Remove Legacy Pokémon from current team selections before initialization.');
 const pool=[...eligible],selected=[];while(selected.length<capacity&&pool.length)selected.push(pool.splice(randomInt(pool.length),1)[0]);
 const picked=new Set(selected.map(p=>p.id));for(const p of eligible)p.legacyPool=picked.has(p.id)?'battle-box':'inactive';
 (s.legacyBoxInitializations||={})[k]={series:s.series,playerId,capacity,initializedAt:now,pokemonIds:[...picked],source:'existing-save-initialization'};
 (s.log||=[]).unshift({id:randomUUID(),playerId,player:s.players.find(p=>p.id===playerId).name,action:'phase',category:'action',type:'legacy-initialization',item:'Initialized Battle Box: '+selected.length+' Pokémon',series:s.series,gym:s.gym,phase:'action',timestamp:now,undoable:false});
}
module.exports={apply,key};
