'use strict';
const {isDeepStrictEqual:equal}=require('node:util'),authority=require('./room-authority.js');
const modifierRoulette=require('./modifier-roulette-commands');
function execute(game,userId,c,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to visit Game Corner.');
 if(!authority.gameplayTrainerIds(game,userId).includes(c.playerId)&&!require('./pending-result-authority').hostCanConfirm(game,userId,'gamecorner',c.command))return fail(403,"Only the Trainer may play; the host may confirm revealed reward choices.");
 if(c.useFlockBonus!==undefined&&(c.command!=='hunt-claim'||typeof c.useFlockBonus!=='boolean'))return fail(400,'Invalid Flock Bonus choice.');
 if(c.useFlockBonus&&!authority.gameplayTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the Birdkeeper may use Flock Bonus.');
 const modifierCommand=modifierRoulette.commands.includes(c.command);
 const alterCommand=require('./alter-ego-commands').commands.includes(c.command);
 if(!modifierCommand&&!alterCommand&&!['casino-keep','casino-reroll','start','roulette-start','roulette-spin','roulette-choice','hunt-start','hunt-roll','hunt-continue','hunt-claim'].includes(c.command)||Object.keys(c).some(k=>!['command','playerId','useFlockBonus','indices','offerIndex','pokemonId','tokenIndex','requestId','expectedVersion','clientId',...(modifierCommand?['choiceId']:[]),...(alterCommand?['cardIndex','choiceId','replacementId','destinationId']:[])].includes(k))||![c.playerId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=160)
  ||(['modifier-roulette-choose','alter-ego-claim'].includes(c.command)?(typeof c.choiceId!=='string'||!c.choiceId||c.choiceId.length>200):Object.hasOwn(c,'choiceId'))
  ||(c.command==='alter-ego-reveal'?(!Number.isInteger(c.cardIndex)||c.cardIndex<0||c.cardIndex>=12):Object.hasOwn(c,'cardIndex'))
  ||(['replacementId','destinationId'].some(k=>Object.hasOwn(c,k)&&(c.command!=='alter-ego-claim'||typeof c[k]!=='string'||c[k].length>200))))return fail(400,'Invalid Game Corner command.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.indices||[],c.offerIndex??null,c.pokemonId||'',c.tokenIndex??null,...(c.useFlockBonus?['flock-bonus']:[]),...(modifierCommand?[c.choiceId??null]:[]),...(alterCommand?[c.cardIndex??null,c.choiceId??null,c.replacementId||'',c.destinationId||'']:[])]),prior=game.gameCornerReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload the current game before starting this visit.');
 if(['roulette-choice','hunt-claim','alter-ego-claim'].includes(c.command)&&(game.state.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking))return fail(409,'Finish the pending response chain before confirming rewards.');
 const next=structuredClone(game);
 try{
   c=require('./casino-regular').route(next.state,c);
   if(c.command==='start'){
     require('./game-corner-visit.js').start(next,c.playerId,now);
     const decision=next.undoFoundation.decisions.at(-1);
     if(decision.afterVisit.casinoRegular){
       require('./class-actor-roles').commit(game,next,c.playerId,'gambler.casino-regular',decision);
       if(decision.actorPatch){
         // Only this visit can continue the committed Role through its result review.
         const visit=next.state.actionServiceSessions.find(v=>v.id===decision.visitId);
         visit.casinoRoleDecisionId=decision.afterVisit.casinoRoleDecisionId=decision.id;
       }
     }
   }
   else if(modifierRoulette.commands.includes(c.command))modifierRoulette.apply(next,c,now);
   else if(require('./alter-ego-commands').commands.includes(c.command))require('./alter-ego-commands').apply(next,c,now);
   else if(c.command.startsWith('hunt-'))require('./legendary-hunt-commands.js').apply(next,c,now);
   else require('./token-roulette-commands.js').apply(next,c,now);
 }catch(error){return fail(409,error.message);}
 (next.gameCornerReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;
 if(c.command==='hunt-claim'){
  const decision=next.undoFoundation?.decisions.at(-1);
  require('./acquisition-history').record(game,next,'legendary-hunt',decision);
  if(decision?.acquisitionBatch?.rows?.length)decision.coinCaughtAt=now;
 }
 return {ok:true,game:next};
}
function snapshotConflict(game,incoming){
 if(!authority.linked(game))return '';
 const presence=state=>(state?.interactionEvents||[]).filter(row=>row.sourceType===modifierRoulette.presenceType);
 if(!equal(presence(game.state),presence(incoming)))return 'Gym Modifier Roulette protection requires server commands.';
 const payments=state=>(state?.moneyLedger||[]).filter(row=>row.sourceType==='game-corner'&&row.sourceLabel==='Gym Modifier Roulette');
 if(!equal(payments(game.state),payments(incoming)))return 'Gym Modifier Roulette payments require server commands.';
 const oldSessions=game.state?.actionServiceSessions||[],newSessions=incoming.actionServiceSessions||[];
 for(const old of oldSessions.filter(v=>v.locationId==='gamecorner')){
  const next=newSessions.find(v=>v.id===old.id);
  if(!next||['locationId','playerId','series','gym','actionVisitId','serverOwned','cityGrantId'].some(k=>!equal(old[k],next[k])))return 'Game Corner visit identity requires server commands.';
  if(old.status!=='active'&&next.status==='active')return 'A finished Game Corner visit cannot be reopened.';
  if(!equal(old.roulette,next.roulette)||!equal(old.serverRoulette,next.serverRoulette))return 'Token Roulette requires server commands.';
  if((old.pending?.type==='roulette-choice'||next.pending?.type==='roulette-choice')&&!equal(old.pending,next.pending))return 'Roulette choices require server commands.';
  if((old.playedGames||[]).includes('token-roulette')!==(next.playedGames||[]).includes('token-roulette')||!equal((old.purchases||[]).filter(p=>p.name==='Token Roulette'),(next.purchases||[]).filter(p=>p.name==='Token Roulette')))return 'Roulette payment requires server commands.';
  if(old.roulette?.status==='playing'&&!equal(old.houseCredit,next.houseCredit))return 'Active Roulette credit requires server commands.';
  if(['fullHouseJackpot','casinoRegular','appraisalId','casinoRoleDecisionId','casinoReview','casinoRerollUsed','actionCost','modifierRoulette','alterEgo','hunt','serverHunt','houseCredit','casinoNightId','highRoller','appliedPerks','playedGames','purchases','lossCreditGames','results','pending'].some(k=>!equal(old[k],next[k])))return 'Game Corner decisions require server commands.';
  if(!old.serverOwned)continue;
  if(['status','actionOperationReady','actionOperationFinishedAt','completedAt'].some(k=>!equal(old[k],next[k])))return 'Finish Game Corner through its server completion command.';
  const linked=s=>{const gym=Object.values(s.actionPhaseState?.selections||{}).find(g=>g.series===old.series&&Number(g.gym)===Number(old.gym));return {action:gym?.playerVisits?.[old.playerId]?.find(v=>v.id===old.actionVisitId),operation:gym?.actionOperations?.find(o=>o.visitId===old.actionVisitId)};};
  if(!equal(linked(game.state),linked(incoming)))return 'Game Corner Action records require server commands.';
 }
 if(game.state?.players?.length&&newSessions.some(v=>v.locationId==='gamecorner'&&!oldSessions.some(old=>old.id===v.id)))return 'Start Game Corner through its server command.';
 return '';
}
module.exports={execute,snapshotConflict};
