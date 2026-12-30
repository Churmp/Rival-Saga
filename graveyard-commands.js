'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const authority=require('./room-authority.js');
function execute(game,userId,c,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to visit Graveyard.');
 if(!authority.gameplayTrainerIds(game,userId).includes(c.playerId))return fail(403,"Only the Trainer's account can start this visit.");
 const lucky=require('./perk-lucky-break').riteCommands.includes(c.command);
 if(lucky&&(!Number.isInteger(c.optionIndex)||typeof c.riteId!=='string'||Object.keys(c).some(k=>!['command','playerId','riteId','optionIndex','requestId','expectedVersion','clientId'].includes(k))))return fail(400,'Invalid Graveyard comparison.');
 if(!lucky&&!['start','start-sacrifice','sacrifice','choose-rite','resolve-rite','remove-token','recover-pending'].includes(c.command)||Object.keys(c).some(k=>!['command','playerId','pokemonIds','riteId','targetIds','dirtyTricks','ownerId','tokenId','optionIndex','requestId','expectedVersion','clientId','passId'].includes(k))||(c.passId!==undefined && (!['start','start-sacrifice'].includes(c.command) || typeof c.passId!=='string' || !c.passId || c.passId.length>160))||![c.playerId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=160))return fail(400,'Invalid Graveyard command.');
 if(c.dirtyTricks!==undefined&&(c.command!=='resolve-rite'||c.dirtyTricks!==true))return fail(400,'Dirty Tricks needs a targeted Rite.');
 const fingerprint=JSON.stringify([c.command,c.playerId,...(c.dirtyTricks?['dirty-tricks']:[]),...(c.passId?[c.passId]:[]),c.pokemonIds||[],c.riteId||'',c.optionIndex??null,c.targetIds||[],c.ownerId||'',c.tokenId||'']);
 const prior=game.graveyardVisitReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload the game before starting this visit.');
 if(require('./class-cold-storage').pending(game).length)return fail(409,'Finish Cold Storage in Live Referee before continuing.');
 if((game.state.interactionEvents||[]).some(e=>e.sourceType==='guardian-choice'&&e.status==='open'))return fail(409,'Finish the Guardian Angel choice first.');
 if(!lucky&&game.state.actionServiceSessions?.some(v=>v.locationId==='graveyard'&&v.status==='active'&&v.playerId===c.playerId&&v.luckyRite?.stage==='comparing'))return fail(409,'Finish Lucky Break first.');
 const next=structuredClone(game);
 const rival=require('./class-rival-infamy');
 const cost=c.dirtyTricks&&rival.payment(next.state,c.playerId,'dirty-tricks',2);
 if(c.dirtyTricks&&!cost)return fail(409,'Dirty Tricks requires an active Rival with 2 Infamy.');
 if(cost)rival.commit(next.state,cost);
 try{
  if(c.command==='start'||c.command==='start-sacrifice'){
   require('./graveyard-visit.js').start(next,c.playerId,now,c.passId);
   // Commit the reservation and the exact confirmed releases together or neither.
   if(c.command==='start-sacrifice')require('./graveyard-sacrifice.js').apply(next,c,now);
  }else if(c.command==='sacrifice')require('./graveyard-sacrifice.js').apply(next,c,now);else if(lucky||c.command==='choose-rite')require('./graveyard-rite-choice.js').apply(next,c,now);else if(c.command==='resolve-rite')require('./graveyard-rite-resolution.js').apply(next,c,now);else if(c.command==='remove-token')require('./graveyard-token-command.js').apply(next,c,now);else require('./graveyard-recovery.js').apply(next,c,now);}catch(error){if(error.guardianPending||error.presencePending){const staged=require('./guardian-direct-choice').open(game,c,error.guardianPending||error.presencePending,now,undefined,error.presencePending?'presence':'guardian');if(cost)rival.commit(staged.game.state,cost);
 staged.game.graveyardVisitReceipts=[...(game.graveyardVisitReceipts||[]),{id:c.requestId,userId,fingerprint,...(cost?{cost}:{})}];return staged;}return fail(409,error.message);}
 try{settleCompensation(game,next,c,now,cost);}catch(error){return fail(409,error.message);}
 (next.graveyardVisitReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;
 return {ok:true,game:next};
}
function settleCompensation(game,next,c,now,cost){
 if(c.command==='remove-token'){
   const d=next.undoFoundation?.decisions?.at(-1);
   if(d?.type==='undoGraveyardToken'&&d.afterSession.destroyedTokens?.length>(d.beforeSession.destroyedTokens?.length||0))
     settleInfamy(game,next,d,[d.afterSession.destroyedTokens.at(-1).ownerId]);
   return;
 }
 if(c.command!=='resolve-rite')return;
 const d=next.undoFoundation?.decisions?.at(-1),rite=d?.afterSession?.rites?.find(r=>r.id===c.riteId);
 if(d?.type!=='undoGraveyardResolution'||!rite)return;
 const s=next.state,options={state:s,series:s.series,gym:s.gym,phase:'action',seriesOrder:s.seriesOrder||[s.series]};
 const effects=require('./token-control-effects');
 const applied=d.afterStatuses.filter(status=>{
   if(rite.choice.family!=='lingering-hex')return status.sourceEffectId===d.id;
   if(!rite.targetIds.includes(status.id)||(['ban','restrict'].includes(status.type)&&effects.canonicalScopeRecord(status).applicationScope==='globalSpecies'))return false;
   const old=d.beforeStatuses.find(row=>row.id===status.id);
   return old&&(old.expiresAtGym!==status.expiresAtGym||old.expiresAtSeries!==status.expiresAtSeries);
 });
 const owners=(s.pokemonRecords||[]).filter(p=>!p.rental&&!['Released','Removed'].includes(p.status)&&applied.some(status=>effects.statusAffectsPokemon(status,p,options))).map(p=>p.trainerId);
 const resolved=s.actionServiceSessions.find(v=>v.id===d.sessionId)?.rites?.find(r=>r.id===rite.id);
 if(resolved){
   resolved.appliedOwnerIds=[...new Set(owners)];
   rite.appliedOwnerIds=[...resolved.appliedOwnerIds];
 }
 const payments=require('./insurance-fraud').award(game.state,s,{id:d.id,actorPlayerId:c.playerId,phase:'action'},owners,now);
 settleInfamy(game,next,d,owners);
 if(c.dirtyTricks){
   const paid=cost||game.graveyardVisitReceipts?.find(row=>row.id===c.requestId&&row.cost?.id===c.playerId)?.cost;
   if(!paid)throw Error('Missing Dirty Tricks payment.');
   d.infamy=[{...paid,after:d.infamy?.[0]?.after||paid.after}];
   next.state.log.find(row=>row.id===d.id).item+=' · Dirty Tricks −2 Infamy';
 }
 if(payments.length)d.insurancePayments=structuredClone(payments);
 const beforeCompensation={players:s.players};
   if(rite.choice.family==='restrict-rite'){
    const payout=require('./class-compensation');
    const result={result:'resolved',reason:''};payout.settleRecipients(game,next,{id:d.id,actorPlayerId:c.playerId},owners,result,now);d.compensation=payout.capture(beforeCompensation,next.state,d.id);
    if(result.compensationPayouts?.length)next.state.log.find(l=>l.id===d.id).item+=result.reason;
   }

}
function settleInfamy(game,next,d,owners){
 const patch=require('./class-rival-infamy').gain(game.state,next.state,d.playerId,owners);
 if(!patch)return;
 d.infamy=[patch];
 next.state.log.find(l=>l.id===d.id).item+=patch.summary;
}
function snapshotConflict(game,incoming){
 if(!authority.linked(game))return '';
 const oldSessions=game.state?.actionServiceSessions||[],newSessions=incoming.actionServiceSessions||[];
 for(const old of oldSessions.filter(v=>v.locationId==='graveyard')){
  const next=newSessions.find(v=>v.id===old.id);
  if(!next||['locationId','playerId','series','gym','actionVisitId','serverOwned','passAssignmentId','cityGrantId','graveyardLicense'].some(k=>!equal(old[k],next[k])))return 'Graveyard visit identity requires server commands.';
  if(!equal(old.luckyRite,next.luckyRite)||!equal(old.rites?.map(r=>r.luckyEligible),next.rites?.map(r=>r.luckyEligible))||
     old.luckyRite?.stage==='comparing'&&!equal(old,next))return 'Resolve Lucky Break in Graveyard.';
  if(!equal(old.darkMoonId,next.darkMoonId))return 'Graveyard Rite quality requires server commands.';
  if(old.status!=='active'&&next.status==='active')return 'A finished Graveyard visit cannot be reopened by a browser save.';
  if(old.serverSacrifice){
   if(['serverSacrifice','sacrificeLocked','sacrifices','destroyValue'].some(k=>!equal(old[k],next[k]))||!equal((old.rites||[]).map(r=>({id:r.id,options:r.options})),(next.rites||[]).map(r=>({id:r.id,options:r.options}))))return 'Graveyard sacrifices and Rite offers require server commands.';
  }else if(next.serverSacrifice||next.sacrificeLocked!==old.sacrificeLocked||!equal(next.sacrifices,old.sacrifices)||next.destroyValue!==old.destroyValue||!equal((old.rites||[]).map(r=>({id:r.id,options:r.options})),(next.rites||[]).map(r=>({id:r.id,options:r.options}))))return 'Confirm sacrifices through the server command.';
  for(const rite of old.rites||[]){const updated=next.rites?.find(r=>r.id===rite.id);
   if(!updated||['choice','curseOptions','serverChoice'].some(k=>!equal(rite[k],updated[k])))return 'Choose Graveyard Rites through the server command.';
   if((rite.serverChoice||rite.serverResolved)&&!equal(rite,updated))return 'Resolve Graveyard Rites through server commands.';
   if(rite.status==='choice'&&updated.status!==rite.status)return 'Choose Graveyard Rites through the server command.';
   if(rite.choice?.family==='curse-ritual'&&!equal(rite,updated))return 'Resolve Curse Rituals through the server command.';
  }
  if(['spentValue','destroyedTokens','robberyRemaining'].some(k=>!equal(old[k],next[k])))return 'Graveyard Token removal requires server commands.';
  if(!equal(old.pendingEffectId||'',next.pendingEffectId||''))return 'Recover pending Graveyard effects through the server command.';
  if(!equal(old.rites||[],next.rites||[])||!equal(old.results||[],next.results||[]))return 'Graveyard decisions require server commands.';
  if(!old.serverOwned)continue;
  if(['status','actionOperationReady','actionOperationFinishedAt','completedAt'].some(k=>!equal(old[k],next[k])))return 'Finish Graveyard through the server completion command.';
  const linked=s=>{const gym=Object.values(s.actionPhaseState?.selections||{}).find(g=>g.series===old.series&&Number(g.gym)===Number(old.gym));return {action:gym?.playerVisits?.[old.playerId]?.find(v=>v.id===old.actionVisitId),operation:gym?.actionOperations?.find(o=>o.visitId===old.actionVisitId)};};
  const stable=linked;
  if(!equal(stable(game.state),stable(incoming)))return 'Graveyard Action accounting requires server commands.';
 }
 for(const event of game.state?.interactionEvents||[]){if(event.sourceType!=='graveyard')continue;
  const next=incoming.interactionEvents?.find(e=>e.id===event.id);
  if(!next||['status','resolution','payload','sourceType','actorPlayerId'].some(k=>!equal(event[k],next[k])))return 'Pending Graveyard effects require server recovery or resolution.';
 }
 if((incoming.interactionEvents||[]).some(e=>e.sourceType==='graveyard'&&!(game.state?.interactionEvents||[]).some(old=>old.id===e.id)))return 'Graveyard effects resolve through server commands.';
 if(game.state?.players?.length&&newSessions.some(v=>v.locationId==='graveyard'&&!oldSessions.some(old=>old.id===v.id)))return 'Start Graveyard through its server command.';
 return '';
}
module.exports={execute,snapshotConflict,settleCompensation};
