'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const authority=require('./room-authority.js');
function execute(game,userId,c,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to visit Graveyard.');
 if(!authority.controlledTrainerIds(game,userId).includes(c.playerId))return fail(403,"Only the Trainer's account can start this visit.");
 if(!['start','sacrifice','choose-rite','resolve-rite','remove-token','recover-pending'].includes(c.command)||Object.keys(c).some(k=>!['command','playerId','pokemonIds','riteId','targetIds','ownerId','tokenId','optionIndex','requestId','expectedVersion','clientId'].includes(k))||![c.playerId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=160))return fail(400,'Invalid Graveyard command.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.pokemonIds||[],c.riteId||'',c.optionIndex??null,c.targetIds||[],c.ownerId||'',c.tokenId||'']);
 const prior=game.graveyardVisitReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload the game before starting this visit.');
 if((game.state.interactionEvents||[]).some(e=>e.sourceType==='guardian-choice'&&e.status==='open'))return fail(409,'Finish the Guardian Angel choice first.');
 const next=structuredClone(game);
 try{if(c.command==='start')require('./graveyard-visit.js').start(next,c.playerId,now);else if(c.command==='sacrifice')require('./graveyard-sacrifice.js').apply(next,c,now);else if(c.command==='choose-rite')require('./graveyard-rite-choice.js').apply(next,c,now);else if(c.command==='resolve-rite')require('./graveyard-rite-resolution.js').apply(next,c,now);else if(c.command==='remove-token')require('./graveyard-token-command.js').apply(next,c,now);else require('./graveyard-recovery.js').apply(next,c,now);}catch(error){if(error.guardianPending){const staged=require('./guardian-direct-choice').open(game,c,error.guardianPending,now);staged.game.graveyardVisitReceipts=[...(game.graveyardVisitReceipts||[]),{id:c.requestId,userId,fingerprint}];return staged;}return fail(409,error.message);}
 (next.graveyardVisitReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;
 return {ok:true,game:next};
}
function snapshotConflict(game,incoming){
 if(!authority.linked(game))return '';
 const oldSessions=game.state?.actionServiceSessions||[],newSessions=incoming.actionServiceSessions||[];
 for(const old of oldSessions.filter(v=>v.locationId==='graveyard')){
  const next=newSessions.find(v=>v.id===old.id);
  if(!next||['locationId','playerId','series','gym','actionVisitId','serverOwned','cityGrantId','graveyardLicense'].some(k=>!equal(old[k],next[k])))return 'Graveyard visit identity requires server commands.';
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
module.exports={execute,snapshotConflict};
