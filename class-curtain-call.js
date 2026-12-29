'use strict';
const classes=require('./class-ability-source');
const teams=require('./team-rule-context');
const effects=require('./token-control-effects');
const ability='fairy-tale-girl.curtain-call';
function source(s,id){
  const access=classes.forAbility(s,id,ability);
  if(!access?.record)return;
  const {instanceId,roleId,record}=access;
  if(!roleId)return {instanceId};
  const role=record.actorRoles.current?.id===roleId?record.actorRoles.current:
    classes.retained(s,record).find(r=>r.id===roleId);
  return {instanceId,roleId,roleOrigin:role.origin};
}
// Both halves belong to the same prepared swap. A later copy cannot upgrade it.
function preparation(game,event){
  const owner=source(game.state,event.actorPlayerId);
  if(!owner)return;
  const record=game.privateGameplayRecords?.find(r=>r.kind==='parting-shot-preparation'&&r.sourceEffectId===event.id);
  if(!record||record.curtain&&record.curtain.instanceId!==owner.instanceId)return;
  if(owner.roleId&&!record.curtain?.roleId)return;
  return record;
}

function curses(s,pokemonId){
  const mon=teams.findPokemon(s,pokemonId);
  if(!mon||effects.riskContractActive(s,'devil-s-contract',pokemonId))return [];
  const options=require('./server-team-rules').ruleOptions(s);
  const statuses=teams.pokemonStatuses(s,pokemonId,effects,options);
  return teams.activeStatuses(s,{},effects,options).filter(r=>r.isCurse&&r.type!=='curse-purge'&&!r.payload?.globalPurge&&
    (r.type==='curse-devolve'?require('./class-current-transfer-devolve').layers(s,mon,r.id):statuses.includes(r)));
}
function view(game,playerId){
  const s=game.state;
  const owner=source(s,playerId);
  if(!owner)return;
  const team=s.battleTeams?.[s.series+':G'+Number(s.gym)]?.[playerId];
  if(!team?.locked||!Array.isArray(team.lockedSlots))return;
  return {playerId,...(owner.roleId?{actorRole:true}:{}),slots:team.lockedSlots.map(({pokemonRecordId})=>({pokemonId:pokemonRecordId,
    curses:curses(s,pokemonRecordId).map(r=>({id:r.id,name:r.name||r.sourceTokenName||'Curse'}))}))};
}
function selection(s,input,choice){
  const owner=source(s,input.playerId);
  if(!owner)return choice?{error:'Curtain Call is unavailable.'}:{};
  const rows=curses(s,input.outgoingPokemonId);
  if(rows.length>1&&!choice||choice&&!rows.some(r=>r.id===choice))return {error:'Choose one eligible Curse to cleanse.'};
  return {curtain:{...owner,curseId:choice||rows[0]?.id||''}};
}
function cleanse(game,event){
  const s=game.state,record=preparation(game,event);
  if(!record)return;
  const id=record.input.outgoingPokemonId,rows=curses(s,id);
  if(!rows.length)return;
  const row=rows.find(r=>r.id===record.curtain?.curseId)||(rows.length===1?rows[0]:null);
  if(!row)throw Error('Review the outgoing Pokémon’s Curses before swapping.');
  // Exclude only this application. Other copies and future species matches
  // remain subject to their original Curse.
  row.excludedRosterInstanceIds=[...new Set([...(row.excludedRosterInstanceIds||[]),id])];
  if(row.type==='curse-devolve')require('./class-current-transfer-devolve').remove(s,teams.findPokemon(s,id),row.id);
  if(row.applicationScope!=='globalSpecies'&&!(row.affectedRosterInstanceIds||[id]).some(x=>!row.excludedRosterInstanceIds.includes(x)))
    Object.assign(row,{status:'cleansed',removedByEventId:event.id});
}
function followUp(game,event,now){
  const s=game.state,playerId=event.actorPlayerId;
  const record=preparation(game,event);
  if(!record)return;
  const team=s.battleTeams[s.series+':G'+Number(s.gym)][playerId];
  const index=record.baseTeam.lockedSlots.findIndex(slot=>slot.pokemonRecordId===record.input.outgoingPokemonId);
  const pokemonId=team.lockedSlots[index]?.pokemonRecordId;
  const target=teams.activeRoster(s,playerId).find(p=>p.id===pokemonId);
  if(!target||pokemonId===record.input.outgoingPokemonId)throw Error('Verify the incoming Party member.');
  const activityId='curtain-call:'+require('node:crypto').randomUUID();
  require('./perk-referee-declaration').publishInSourceWindow(game,{playerId,activityId},target,{
    title:'Curtain Call',tokenId:'silencing-curse',tokenName:'Silencing',logType:'curtain-call',
    sourceType:'class-activation',sourceOwnsUndo:true,payload:{classAbility:'curtain-call',curtainParentId:event.id}},now);
  const {roleId,roleOrigin}=record.curtain||{};
  return {activityId,playerId,pokemonId,...(roleId?{roleId,roleOrigin}:{})};
}
module.exports={view,selection,cleanse,followUp};
