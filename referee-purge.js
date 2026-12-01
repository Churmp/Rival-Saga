'use strict';
const equal=require('node:util').isDeepStrictEqual;
const effects=require('./token-control-effects');
const ignored=new Set(['log','chronologyCounter','activityToasts','activePlayerId','activeTab','activeShop','activityLogFilters']);
const snapshot=state=>Object.fromEntries(Object.entries(state).filter(([key])=>!ignored.has(key)));
function resolve(game,event,options){
 const phase=game.state.phaseState?.[game.state.series+':G'+Number(game.state.gym)];
 if(phase?.currentPhase!=='battle'||phase.battlePhase?.substep!=='sabotage'||event.responses?.some(r=>r.type!=='pass'))return {result:'systemFailure',reason:'Purge requires Sabotage and cannot have responses.',statusIds:[]};
 const result=effects.resolvePurgeMarker(game.state,{sourceEffectId:event.id,actorPlayerId:event.actorPlayerId}, {...options,phase:'sabotage'});
 if(result.status)result.status.serverManaged=true;
 return result;
}
function settle(game,patch,now){
 const state=game.state,key=state.series+':G'+Number(state.gym),phase=state.phaseState?.[key]?.currentPhase;
 const pending=(state.lingeringStatuses||[]).filter(s=>s.type==='curse-purge'&&s.status==='active');
 if(!pending.length)return [];
 if(pending.some(s=>s.series!==state.series||Number(s.gym)!==Number(state.gym)))throw Error('Resolve the previous Gym’s Purge before advancing.');
 if(!['battle-results','shop'].includes(phase))return [];
 if(!(state.gymResults||[]).some(r=>r.series===state.series&&Number(r.gym)===Number(state.gym)&&!r.undone)){
  if(phase==='shop')throw Error('Complete Battle payout before Purge cleanup and Shop.');
  return [];
 }
 for(const marker of pending){
  const source=state.interactionEvents?.find(e=>e.id===marker.sourceEffectId);
  if(!marker.serverManaged||!source||source.payload?.tokenId!=='purge-curse'||source.resolution!=='resolved'
   ||!require('./referee-legacy-authority').hasAuthoritativeDeclaration(game,source.id)
   ||!Object.values(game.refereeResolutionReceipts||{}).some(r=>{try{return JSON.parse(r.identity)[0]===source.id&&r.resolution?.result==='resolved';}catch{return false;}}))throw Error('Purge requires its authoritative declaration. Legacy markers need recovery review.');
 }
 const completed=require('./completed-battle-targets').completionCandidate(game,state.series,state.gym);
 if(!completed.ok)throw Error(completed.reason);
 const targets=completed.source.pokemonIds.map(id=>{
  const rows=(state.pokemonRecords||[]).flatMap((p,index)=>p.id===id?[{pokemon:p,path:['pokemonRecords',index]}]:[]);
  for(const [index,session] of (state.actionServiceSessions||[]).entries())if(session.locationId==='ranger-base'&&session.series===state.series&&Number(session.gym)===Number(state.gym)&&session.rental?.pokemon?.id===id)rows.push({pokemon:session.rental.pokemon,path:['actionServiceSessions',index,'rental','pokemon']});
  if(rows.length!==1)throw Error('A brought Purge participant is missing or ambiguous. No releases were saved.');
  return rows[0];
 });
 // All identities and authority are checked before the first mutation.
 const change=(path,after)=>{
  const holder=path.slice(0,-1).reduce((v,k)=>v[k],state),key=path.at(-1),before=holder[key]??null;
  if(equal(before,after))return;
  (patch.arena||=[]).push({path,entityId:['players','pokemonRecords'].includes(path[0])?holder.id:'',before:structuredClone(before),after:structuredClone(after)});holder[key]=structuredClone(after);
 };
 const sourceId=pending[0].sourceEffectId;
 for(const target of targets)for(const [field,value] of Object.entries({status:'Released',rosterType:'Released',unrecoverable:true,releaseReason:'Purge',releasedAt:now,releasedSeries:state.series,releasedGym:Number(state.gym),releasedByEffectId:sourceId}))change([...target.path,field],value);
 const ids=new Set(completed.source.pokemonIds);
 for(const [index,player] of state.players.entries())if(Array.isArray(player.pokemonIds))change(['players',index,'pokemonIds'],player.pokemonIds.filter(id=>!ids.has(id)));
 for(const marker of pending){
  const before=structuredClone(marker);Object.assign(marker,{status:'resolved',resolvedAt:now,payload:{...marker.payload,completedBattleSource:completed.source,releasedRosterInstanceIds:[...ids]}});(patch.statuses||=[]).push({id:marker.id,before,after:structuredClone(marker)});
  const index=state.interactionEvents.findIndex(e=>e.id===marker.sourceEffectId);
  change(['interactionEvents',index,'payload','historicalBattleSourceId'],require('./completed-battle-targets').sourceId(completed.source));
 }
 const entry={id:'purge-boundary:'+require('node:crypto').randomUUID(),type:'purge-post-battle',action:'token',category:'tokens',title:'Purge resolved',summary:`Purge released all ${ids.size} brought Pokémon. These releases are unrecoverable.`,item:`Purge released ${ids.size} brought Pokémon.`,linkedEventId:sourceId,playerIds:state.players.map(p=>p.id),series:state.series,gym:state.gym,timestamp:now,undoable:true};
 (state.log||=[]).unshift(entry);(patch.log||=[]).push(structuredClone(entry));return [entry];
}
function capture(before,after,entry){
 return {id:entry.id,type:'undoPurgeBoundary',playerId:'',status:'available',series:after.state.series,gym:after.state.gym,
  expected:structuredClone(snapshot(after.state)),changes:Object.keys({...before.state,...after.state}).filter(k=>!ignored.has(k)&&!equal(before.state[k],after.state[k])).map(key=>({key,existed:Object.hasOwn(before.state,key),before:structuredClone(before.state[key])})),
  historyBefore:structuredClone(before.latestCompletedBattleTargets||null),historyAfter:structuredClone(after.latestCompletedBattleTargets||null),lifecycleLogIds:[entry.id]};
}
function reason(game,decision){return !equal(game.latestCompletedBattleTargets||null,decision.historyAfter)?'Undo later Battle history changes first.':require('./referee-boundary-undo').reason(game,decision);}
function reverse(game,decision,now){require('./referee-boundary-undo').reverse(game,decision,now);game.latestCompletedBattleTargets=structuredClone(decision.historyBefore);}
function protectedView(state){const view=p=>({id:p.id,status:p.status,rosterType:p.rosterType,unrecoverable:p.unrecoverable,releasedByEffectId:p.releasedByEffectId});return {pokemon:(state.pokemonRecords||[]).filter(p=>p.releaseReason==='Purge').map(view),rentals:(state.actionServiceSessions||[]).filter(s=>s.rental?.pokemon?.releaseReason==='Purge').map(s=>({id:s.id,pokemon:view(s.rental.pokemon)}))};}
module.exports={resolve,settle,capture,reason,reverse,protectedView};
