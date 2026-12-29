'use strict';
const timing=require('./provisional-declaration-runtime');
const history=require('./completed-battle-targets');
const equal=require('node:util').isDeepStrictEqual;

// Freeze public battle identities at the boundary, before temporary Classes expire.
// Move access and unrevealed sets do not belong in this shared record.
function settle(game,previous,patch,now){
  const s=game.state,key=s.series+':G'+Number(s.gym);
  if(!previous||previous.series!==s.series||Number(previous.gym)!==Number(s.gym)||timing.phaseFor(s)!=='shop'||
    timing.phaseStateRecord(previous)?.flowState==='endGym'||timing.phaseStateRecord(s)?.flowState!=='endGym')return;
  const classes=require('./class-ability-source');
  const sources=(previous.players||[]).map(({id})=>{
    const role=classes.forAbility(previous,id,'youngster.role-model');
    const breakout=classes.forNative(previous,id,'youngster.breakout-performance');
    return {id,source:role||breakout,role,breakout};
  })
    .filter(row=>row.source?.record);
  if(!sources.length)return;
  if(!game.battlePreparationReceipts?.some(r=>r.gymId===key&&r.broughtPokemonByPlayer))return;
  const completed=history.completionCandidate(game,s.series,s.gym);
  if(!completed.ok||!equal(completed.source,game.latestCompletedBattleTargets))throw Error('Youngster Gym rewards require verified Battle results.');
  const sourceId=history.sourceId(completed.source),mvps=require('./pokemon-mvp-stats').gymMvps(s);
  const before=s.youngsterGymRewards??null,after={...before},entries=[];
  for(const {id,source,role,breakout} of sources){
    if(after[id]?.sourceId===sourceId)continue;
    const party=completed.partyByPlayer.find(p=>p.playerId===id);
    if(!party)continue;
    const kos=new Map();
    if(breakout?.record)for(const record of s.battleRecords.filter(b=>completed.source.battleRecordIds.includes(b.id))){
      const side=record.player1Id===id?1:record.player2Id===id?2:0;
      if(!side)continue;
      for(const mon of record['player'+side+'Pokemon']){
        if(!require('./perk-runtime').recordedKoCount(mon.kos))throw Error('Record the Youngster’s KOs before ending the Gym.');
        kos.set(mon.pokemonId,(kos.get(mon.pokemonId)||0)+Number(mon.kos));
      }
    }
    after[id]={sourceId,gymId:key,classInstanceId:source.instanceId,...(source.roleId?{roleId:source.roleId}:{}),broughtIds:[...party.pokemonIds],
      rivalMvps:!role?.record?[]:[...mvps].filter(([owner])=>owner!==id).map(([playerId,p])=>({playerId,pokemonId:p.id,name:p.currentSpecies||p.name})),
      breakoutIds:[...kos].filter(([pokemonId,total])=>total>=10&&party.pokemonIds.includes(pokemonId)).map(([pokemonId])=>pokemonId)};
    after[id].breakoutPokemon=after[id].breakoutIds.flatMap(pokemonId=>{
      const mon=require('./team-rule-context').findPokemon(s,pokemonId);
      if(!mon)return [];
      const name=mon.currentSpecies||mon.name;
      const species=require('pokemon-showdown').Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(name));
      return [{id:pokemonId,name,types:[...species.types]}];
    });
    entries.push({id:'youngster-gym-end:'+sourceId+':'+id,type:'youngster-gym-end',category:'classes',action:'class',playerId:id,playerIds:[id],
      series:s.series,gym:s.gym,phase:'shop',timestamp:now,undoable:false,item:source.roleId?'Actor · Role Model recorded rival Gym MVPs.':!role?'Checked Breakout Performance.':!breakout?'Recorded rival Gym MVPs.':'Recorded Gym MVPs and checked Breakout Performance.'});
  }
  if(!entries.length)return;
  s.youngsterGymRewards=after;
  (patch.fields||=[]).push({key:'youngsterGymRewards',before,after:structuredClone(after)});
  (s.log||=[]).unshift(...entries);(patch.log||=[]).push(...entries);
}
module.exports={settle};
