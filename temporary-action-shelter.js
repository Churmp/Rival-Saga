'use strict';
const {randomUUID}=require('node:crypto');
const shelter=require('./class-shelter-release');
const timing=require('./provisional-declaration-runtime');

function locked(game,visitKey){
  return (game.undoFoundation?.decisions||[]).some(d=>d.status==='available'&&d.continuation?.temporaryVisitKey===visitKey);
}

// Called after the destination has validated its complete selection on a private working copy.
function offer(game,kind,userId,command,visitKey,result,fingerprint,now){
  const donor=game.state.pokemonRecords.find(p=>p.id===result.releasedPokemonId);
  if(!donor||!shelter.canOffer(game.state,donor))return;
  const next=structuredClone(game);
  const continuation={temporaryVisitKey:visitKey,userId,command:structuredClone(command),cost:result.cost};
  shelter.open(next,{command:kind,requestId:command.requestId},donor,userId,fingerprint,now,continuation);
  return {ok:true,game:next,outcome:{summary:'Waiting for Rescue Shelter.',pending:true}};
}
function resume(game,start,negated,now){
  const saved=start.continuation;
  const command={...saved.command,expectedVersion:game.version,requestId:randomUUID()};
  const deps={shelter:saved,negated};
  return require('./temporary-action-commands').execute(game,saved.userId,command,now,deps);
}
function check(game,start){
  const c=start.continuation,estate=start.boundary.source.kind==='estate-office';
  const gym=timing.actionGymState(game.state);
  const current=estate?timing.activeDestinationCommit(gym)?.id:timing.actionDecisionContext(game.state).operation?.linkedFeatureSessionId;
  if(timing.phaseFor(game.state)!=='action'||current!==c.temporaryVisitKey)throw Error('Restore the original temporary visit first.');
}
module.exports={locked,offer,resume,check};
