'use strict';
const {isDeepStrictEqual:equal}=require('node:util'),authority=require('./room-authority.js');
function execute(game,userId,c,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to visit Game Corner.');
 if(!authority.controlledTrainerIds(game,userId).includes(c.playerId)&&!require('./pending-result-authority').hostCanConfirm(game,userId,'gamecorner',c.command))return fail(403,"Only the Trainer may play; the host may confirm revealed reward choices.");
 if(!['start','roulette-start','roulette-spin','roulette-choice','hunt-start','hunt-roll','hunt-continue','hunt-claim'].includes(c.command)||Object.keys(c).some(k=>!['command','playerId','indices','offerIndex','pokemonId','tokenIndex','requestId','expectedVersion','clientId'].includes(k))||![c.playerId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=160))return fail(400,'Invalid Game Corner command.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.indices||[],c.offerIndex??null,c.pokemonId||'',c.tokenIndex??null]),prior=game.gameCornerReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload the current game before starting this visit.');
 if(['roulette-choice','hunt-claim'].includes(c.command)&&(game.state.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking))return fail(409,'Finish the pending response chain before confirming rewards.');
 const next=structuredClone(game);try{if(c.command==='start')require('./game-corner-visit.js').start(next,c.playerId,now);else if(c.command.startsWith('hunt-'))require('./legendary-hunt-commands.js').apply(next,c,now);else require('./token-roulette-commands.js').apply(next,c,now);}catch(error){return fail(409,error.message);}
 (next.gameCornerReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function snapshotConflict(game,incoming){
 if(!authority.linked(game))return '';
 const oldSessions=game.state?.actionServiceSessions||[],newSessions=incoming.actionServiceSessions||[];
 for(const old of oldSessions.filter(v=>v.locationId==='gamecorner')){
  const next=newSessions.find(v=>v.id===old.id);
  if(!next||['locationId','playerId','series','gym','actionVisitId','serverOwned','cityGrantId'].some(k=>!equal(old[k],next[k])))return 'Game Corner visit identity requires server commands.';
  if(old.status!=='active'&&next.status==='active')return 'A finished Game Corner visit cannot be reopened.';
  if(!equal(old.roulette,next.roulette)||!equal(old.serverRoulette,next.serverRoulette))return 'Token Roulette requires server commands.';
  if((old.pending?.type==='roulette-choice'||next.pending?.type==='roulette-choice')&&!equal(old.pending,next.pending))return 'Roulette choices require server commands.';
  if((old.playedGames||[]).includes('token-roulette')!==(next.playedGames||[]).includes('token-roulette')||!equal((old.purchases||[]).filter(p=>p.name==='Token Roulette'),(next.purchases||[]).filter(p=>p.name==='Token Roulette')))return 'Roulette payment requires server commands.';
  if(old.roulette?.status==='playing'&&!equal(old.houseCredit,next.houseCredit))return 'Active Roulette credit requires server commands.';
  if(['hunt','serverHunt','houseCredit','highRoller','appliedPerks','playedGames','purchases','lossCreditGames','results','pending'].some(k=>!equal(old[k],next[k])))return 'Game Corner decisions require server commands.';
  if(!old.serverOwned)continue;
  if(['status','actionOperationReady','actionOperationFinishedAt','completedAt'].some(k=>!equal(old[k],next[k])))return 'Finish Game Corner through its server completion command.';
  const linked=s=>{const gym=Object.values(s.actionPhaseState?.selections||{}).find(g=>g.series===old.series&&Number(g.gym)===Number(old.gym));return {action:gym?.playerVisits?.[old.playerId]?.find(v=>v.id===old.actionVisitId),operation:gym?.actionOperations?.find(o=>o.visitId===old.actionVisitId)};};
  if(!equal(linked(game.state),linked(incoming)))return 'Game Corner Action records require server commands.';
 }
 if(game.state?.players?.length&&newSessions.some(v=>v.locationId==='gamecorner'&&!oldSessions.some(old=>old.id===v.id)))return 'Start Game Corner through its server command.';
 return '';
}
module.exports={execute,snapshotConflict};
