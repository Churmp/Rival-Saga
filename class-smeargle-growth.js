'use strict';
const classes=require('./class-ability-source');
const leases=require('./class-bound-pokemon');
const {teambuilderDataKey:key}=require('./pokemon-identity');
function recipients(state,playerId,instanceId){
  return (state.pokemonRecords||[]).filter(p=>leases.belongs(p,playerId,instanceId)&&
    p.classLease.status!=='expired'&&!p.unrecoverable&&!['Released','Removed'].includes(p.status)&&!['Released','Removed'].includes(p.rosterType));
}

// Evaluate ordinary teaching and inventory with the final Party at Preview.
function teaching(access,pokemon,player,record){
  const moves=[...access.tmMoveOptionsForPokemon(pokemon,player,{includeUnavailable:false}),
    ...access.effectGrantedMoveOptionsForPokemon(pokemon,player,{pokemonRecord:record,standardOnly:true})];
  return [...new Set(moves.map(move=>key(move.name)))];
}

function instances(access,state,slot,player,historical){
  const set=slot.setSnapshot,record=require('./team-rule-context').findPokemon(state,slot.pokemonRecordId);
  const name=slot.selectedBattleSpecies||slot.committedSpeciesAtLock||slot.pokemonName||record?.name;
  const mon={...record,currentSpecies:name,name};
  const species=access.teambuilderPokemonData(mon);
  if(!species||!Array.isArray(set?.moves))throw Error('Restore the final locked sets before settling Class Smeargle.');
  const ordinary=new Set(access.levelUpMoveOptionsForPokemon(mon).map(move=>key(move.name)));
  for(const move of teaching(access,mon,player,record||mon))ordinary.add(move);
  if(historical){
    // Old locks retain selected move provenance but no inventory snapshot.
    for(const row of set.moveProvenance||[])if(['natural','level-up','tm-owned'].includes(row.source))ordinary.add(key(row.moveName));
  }
  const abilities=[...(species.abilities||[]),...(species.hiddenAbilities||[])].map(key);
  return set.moves.filter(move=>move&&!ordinary.has(key(move))).length+
    (set.ability&&!abilities.includes(key(set.ability))?1:0);
}

function preview(state,team,player,historical=false){
  const painter=classes.forClass(state,player.id,'Painter');
  if(!painter?.instanceId||!team?.locked||!recipients(state,player.id,painter.instanceId).length)return null;
  const access=require('./server-team-rules').createAccess(state);
  const count=team.lockedSlots.reduce((total,slot)=>total+(slot.pokemonRecordId?instances(access,state,slot,player,historical):0),0);
  return {instanceId:painter.instanceId,count};
}

function plan(game,paymentId,now){
  const state=game.state,gymKey=state.series+':G'+state.gym;
  const receipt=(game.battlePreparationReceipts||[]).findLast(row=>row.gymId===gymKey&&row.broughtPokemonByPlayer);
  const changes=[];
  for(const player of state.players){
    const painter=classes.forClass(state,player.id,'Painter');
    if(!painter?.instanceId)continue;
    const matches=recipients(state,player.id,painter.instanceId);
    if(!matches.length)continue;
    if(matches.length!==1)throw Error('Recover the exact Class Smeargle before settling Gym payment.');
    const mon=matches[0],team=state.battleTeams?.[gymKey]?.[player.id];
    const capture=receipt?.painterDevelopment?.[player.id];
    if(receipt?.painterDevelopment&&!capture)continue;
    if(!capture&&(!team?.locked||!team.lockedSlots?.some(slot=>slot.pokemonRecordId)))throw Error('Restore the locked Painter party before settling Class Smeargle.');
    const development=capture||preview(state,team,player,true);
    const amount=development.instanceId===painter.instanceId?development.count:0;
    if(!amount)continue;
    const buff={id:'smeargle-growth:'+paymentId+':'+mon.id,sourceType:'class-smeargle-growth',sourcePlayerId:player.id,
      sourceEffectId:'smeargle-growth:'+paymentId+':'+mon.id,sourceName:'Class Smeargle',
      classInstanceId:painter.instanceId,pokemonRecordId:mon.id,type:'levelBonus',amount,series:state.series,gym:Number(state.gym),
      status:'active',duration:'permanent',clearable:true,label:'Class Smeargle +'+amount+' Levels',createdAt:now};
    changes.push({pokemonId:mon.id,hadBuffs:Array.isArray(mon.effectBuffs),add:[buff],remove:[]});
  }
  return changes;
}
module.exports={plan,preview};
