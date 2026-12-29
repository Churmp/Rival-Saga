'use strict';
const equal=require('node:util').isDeepStrictEqual;
const effects=require('./token-control-effects');
const ignored=new Set(['log','chronologyCounter','activityToasts','activePlayerId','activeTab','activeShop','activityLogFilters','liveRefereeCollapsed']);
const snapshot=state=>Object.fromEntries(Object.entries(state).filter(([key])=>!ignored.has(key)));
function resolve(game,event,options){
 const phase=game.state.phaseState?.[game.state.series+':G'+Number(game.state.gym)];
 if(phase?.currentPhase!=='battle'||phase.battlePhase?.substep!=='sabotage'||event.responses?.some(r=>r.type!=='pass'))return {result:'systemFailure',reason:'Purge requires Sabotage and cannot have responses.',statusIds:[]};
 const result=effects.resolvePurgeMarker(game.state,{sourceEffectId:event.id,actorPlayerId:event.actorPlayerId}, {...options,phase:'sabotage'});
 if(result.status)result.status.serverManaged=true;
 return result;
}
function scheduledEvent(game){
 const {series,gym}=game.state;
 const rows=(game.gymEventEngine?.procedures||[]).filter(row=>row.eventId==='the-purge'
  &&row.timing==='post-payout'&&row.series===series&&row.gym===Number(gym)&&row.status==='scheduled');
 if(rows.length>1)throw Error('The Purge has duplicate scheduled sources.');
 return rows[0];
}
function settle(game,patch,now,{paymentId}={}){
 const state=game.state,key=state.series+':G'+Number(state.gym),phase=state.phaseState?.[key]?.currentPhase;
 const pending=(state.lingeringStatuses||[]).filter(s=>s.type==='curse-purge'&&s.status==='active');
 const event=paymentId&&scheduledEvent(game);
 if(!pending.length&&!event)return [];
 if(pending.some(s=>s.series!==state.series||Number(s.gym)!==Number(state.gym)))throw Error('Resolve the previous Gym’s Purge before advancing.');
 if(!['battle-results','shop'].includes(phase))return [];
 if(!(state.gymResults||[]).some(r=>r.series===state.series&&Number(r.gym)===Number(state.gym)&&!r.undone
  &&(!event||r.paymentId===paymentId&&r.finalizedAt))){
  if(event)throw Error('The Purge requires this Gym’s authoritative payout.');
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
  const paths=[];
  for(const [index,pokemon] of (state.pokemonRecords||[]).entries())if(pokemon.id===id)paths.push(['pokemonRecords',index]);
  for(const [index,session] of (state.actionServiceSessions||[]).entries())if(session.locationId==='ranger-base'&&session.series===state.series&&Number(session.gym)===Number(state.gym)&&session.rental?.pokemon?.id===id)paths.push(['actionServiceSessions',index,'rental','pokemon']);
  if(event)for(const [assignmentId,assignment] of Object.entries(state.loanerAssignments||{})){
   if(assignment.pokemon?.id===id&&game.modifierEffectLedger?.instances.some(row=>row.id===assignment.instanceId
    &&row.gymKey===key&&row.modifierId==='loaner-program'&&row.status==='active'))paths.push(['loanerAssignments',assignmentId,'pokemon']);
  }
  if(paths.length!==1)throw Error('A brought Purge participant is missing or ambiguous. No releases were saved.');
  return paths[0];
 }).filter(path=>{
  const participant=path.reduce((value,key)=>value[key],state);
  return participant.paintedCopy || !effects.pokemonHasVeteranProtection(state,participant);
 });
 // Preflight all automatic payments before releasing anything. Event-only
 // Purges have no opposing actor and never award compensation.
 const payout=require('./class-compensation'),paid={state:{...state}},paymentSummary={reason:''};
 const originals = targets.filter(path => path[0] === 'pokemonRecords').map(path => ({...state.pokemonRecords[path[1]]}));
 const victims=targets.filter(path=>path[0]==='pokemonRecords').map(path=>state.pokemonRecords[path[1]])
  .filter(p=>!p.rental&&!['Released','Removed'].includes(p.status)).map(p=>p.trainerId);
 for(const marker of pending){
  const source=state.interactionEvents.find(e=>e.id===marker.sourceEffectId);
  payout.settleRecipients(game,paid,source,victims,paymentSummary,now);
  const awards=require('./insurance-fraud').award(state,paid.state,{...source,phase},victims,now);
  for(const award of awards)paymentSummary.reason+=' '+(state.players.find(p=>p.id===award.playerId)?.name||'Trainer')+' gained $'+award.amount+' from Insurance Fraud.';
 }
 const ledger=paid.state.moneyLedger||[];
 const payments=ledger.slice(0,ledger.length-(state.moneyLedger||[]).length).reverse();
 const previousReceipts=state.classCompensationPayouts;
 // All identities and authority are checked before the first mutation.
 const change=(path,after)=>{
  const holder=path.slice(0,-1).reduce((v,k)=>v[k],state),key=path.at(-1),before=holder[key]??null;
  if(equal(before,after))return;
  (patch.arena||=[]).push({path,entityId:['players','pokemonRecords'].includes(path[0])?holder.id:'',...(event&&path[0]==='actionServiceSessions'?{rentalId:holder.id}:{}),before:structuredClone(before),after:structuredClone(after)});holder[key]=structuredClone(after);
 };
 const sourceId=event?.id||pending[0].sourceEffectId;
 for(const path of targets)for(const [field,value] of Object.entries({status:'Released',rosterType:'Released',unrecoverable:true,releaseReason:'Purge',releasedAt:now,releasedSeries:state.series,releasedGym:Number(state.gym),releasedByEffectId:sourceId}))change([...path,field],value);
 const ids=new Set(targets.map(path=>path.reduce((value,key)=>value[key],state).id));
 for(const [index,player] of state.players.entries())if(Array.isArray(player.pokemonIds))change(['players',index,'pokemonIds'],player.pokemonIds.filter(id=>!ids.has(id)));
 for(const marker of pending){
  const before=structuredClone(marker);Object.assign(marker,{status:'resolved',resolvedAt:now,payload:{...marker.payload,completedBattleSource:completed.source,releasedRosterInstanceIds:[...ids]}});(patch.statuses||=[]).push({id:marker.id,before,after:structuredClone(marker)});
  const index=state.interactionEvents.findIndex(e=>e.id===marker.sourceEffectId);
  change(['interactionEvents',index,'payload','historicalBattleSourceId'],require('./completed-battle-targets').sourceId(completed.source));
 }
 if(event){
  const resolved={...event,status:'completed',completedAt:now,paymentId,completedBattleSource:completed.source};
  game.gymEventEngine={...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(row=>row===event?resolved:row)};
  patch.eventId=event.id;
  if(state.openingFlow?.gymKey===key)state.openingFlow={...state.openingFlow,events:state.openingFlow.events.map(row=>
   row.name==='The Purge'&&row.timing===event.timing?{...row,status:'completed'}:row)};
 }
 if(payments.length){
  // Preserve roster-list cleanup on player rows while applying preflight cash.
  state.players=state.players.map(p=>({...p,balance:paid.state.players.find(r=>r.id===p.id).balance}));
  state.moneyLedger=paid.state.moneyLedger;
  (patch.cash||=[]).push(...structuredClone(payments));
  if(paid.state.classCompensationPayouts!==previousReceipts){
   state.classCompensationPayouts=paid.state.classCompensationPayouts;
   (patch.fields||=[]).push({key:'classCompensationPayouts',before:structuredClone(previousReceipts??null),after:structuredClone(state.classCompensationPayouts)});
  }
 }
 const entry={id:'purge-boundary:'+require('node:crypto').randomUUID(),type:'purge-post-battle',action:'token',category:'tokens',title:'Purge resolved',summary:`Purge released ${ids.size} brought Pokémon. These releases are unrecoverable.`,item:`Purge released ${ids.size} brought Pokémon.`,linkedEventId:sourceId,playerIds:state.players.map(p=>p.id),series:state.series,gym:state.gym,timestamp:now,undoable:true};
 if(event)Object.assign(entry,{id:`${event.id}:release`,action:'gym-event',category:'series',title:'The Purge resolved',undoable:false});
 for(const marker of pending){
  const owner=state.interactionEvents.find(e=>e.id===marker.sourceEffectId).actorPlayerId;
  const before={...state};
  const gain=require('./class-rival-infamy').gain(before,state,owner,victims);
  if(!gain)continue;
  paymentSummary.reason+=gain.summary;
  if(paymentId)(patch.infamy||=[]).push(gain);
  else if(gain.kind==='primary')(patch.fields||=[]).push({key:'classStateByPlayerId',before:before.classStateByPlayerId,after:state.classStateByPlayerId});
 }
 if(paymentSummary.reason){entry.item+=paymentSummary.reason;entry.summary+=paymentSummary.reason;}
 // The delayed Token applies at release. The shared Event has no rival source.
 for(const marker of pending){
  const source=state.interactionEvents.find(e=>e.id===marker.sourceEffectId);
  const result={...state};
  const ended=require('./perk-goated').applied({players:state.players,pokemonRecords:originals},result,
    source.actorPlayerId,source.id,[...ids],now);
  if(ended.length){
   // Deliver only the final status once, including on a repeated lifecycle merge.
   for(const pokemon of ended){
    const index=state.pokemonRecords.findIndex(p=>p.id===pokemon.id);
    for(const field of ['status','rosterType','rosterStatus','removedAt','removedByEffectId','removalReason','log']){
     const row=patch.arena.find(r=>r.entityId===pokemon.id&&r.path[0]==='pokemonRecords'&&r.path[2]===field);
     if(row){row.after=pokemon[field];state.pokemonRecords[index][field]=pokemon[field];}
     else change(['pokemonRecords',index,field],pokemon[field]);
    }
   }
   for(const [i,assignment] of result.perkSystem.assignments.entries()){
    if(assignment!==state.perkSystem.assignments[i])change(['perkSystem','assignments',i],assignment);
   }
   for(const [i,player] of result.players.entries()){
    if(player===state.players[i])continue;
    for(const field of ['perks','pokemon','pokemonIds']){
     const row=patch.arena.find(r=>r.entityId===player.id&&r.path[0]==='players'&&r.path[2]===field);
     if(row){row.after=player[field];state.players[i][field]=player[field];}
     else change(['players',i,field],player[field]);
    }
   }
   const note=' Call Of The Goated ended for '+ended.map(p=>p.name).join(', ')+'.';
   entry.item+=note;entry.summary+=note;
  }
 }
 const cold = require('./class-cold-storage');
 const awardSource = {id:entry.id,...cold.attachReleased(game,{pokemonRecords:originals},entry.id,ids,now)};
 if (awardSource.coldStorageAwards) {
   patch.coldStorageSource = awardSource;
   patch.releaseChoices = state.interactionEvents.filter(e => awardSource.coldStorageAwards.includes(e.id));
   patch.releaseFocus = state.liveTable.currentPendingEventId;
 }
 (state.log||=[]).unshift(entry);(patch.log||=[]).push(structuredClone(entry));return [entry];
}
function capture(before,after,entry){
 const ownedAwards = require('./class-cold-storage').pending(after).filter(row => row.sourceId === entry.id).map(row => row.id);
 return {...(ownedAwards.length ? {coldStorageAwards:ownedAwards} : {}),id:entry.id,type:'undoPurgeBoundary',playerId:'',status:'available',series:after.state.series,gym:after.state.gym,
  expected:structuredClone(snapshot(after.state)),changes:Object.keys({...before.state,...after.state}).filter(k=>!ignored.has(k)&&!equal(before.state[k],after.state[k])).map(key=>({key,existed:Object.hasOwn(before.state,key),before:structuredClone(before.state[key])})),
  historyBefore:structuredClone(before.latestCompletedBattleTargets||null),historyAfter:structuredClone(after.latestCompletedBattleTargets||null),lifecycleLogIds:[entry.id]};
}
function reason(game,decision){
 const blocked = require('./class-cold-storage').sourceReason(game,decision);
 if (blocked) return blocked;
 if(!equal(game.latestCompletedBattleTargets||null,decision.historyAfter))return 'Undo later Battle history changes first.';const canonical=state=>({...state,interactionEvents:(state.interactionEvents||[]).map(e=>{const copy={...e};for(const key of ['transactions','responses'])if(Array.isArray(copy[key])&&!copy[key].length)delete copy[key];for(const key of ['promptPriority','promptResolutions'])if(copy[key]&&typeof copy[key]==='object'&&!Array.isArray(copy[key])&&!Object.keys(copy[key]).length)delete copy[key];return copy;})});return require('./referee-boundary-undo').reason({...game,state:canonical(game.state)},{...decision,expected:snapshot(canonical(decision.expected))});}
function reverse(game,decision,now){
 if (decision.coldStorageAwards?.length) require('./class-cold-storage').reverseSource(game,decision);
 require('./referee-boundary-undo').reverse(game,decision,now);game.latestCompletedBattleTargets=structuredClone(decision.historyBefore);}
function protectedView(state){const view=p=>({id:p.id,status:p.status,rosterType:p.rosterType,unrecoverable:p.unrecoverable,releasedByEffectId:p.releasedByEffectId});return {pokemon:(state.pokemonRecords||[]).filter(p=>p.releaseReason==='Purge').map(view),rentals:(state.actionServiceSessions||[]).filter(s=>s.rental?.pokemon?.releaseReason==='Purge').map(s=>({id:s.id,pokemon:view(s.rental.pokemon)}))};}
module.exports={resolve,settle,scheduledEvent,capture,reason,reverse,protectedView};
