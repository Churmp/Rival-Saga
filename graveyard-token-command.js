'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const timing=require('./provisional-declaration-runtime.js'),effects=require('./token-control-effects.js'),identity=require('./pokemon-identity.js'),catalog=require('./token-effect-contract.js');
function value(token){
 if(!token||token.cannotBeDestroyed||token.reserved||['legacy','game-corner'].includes(token.tokenType)||token.gameCornerTierId||token.gameCornerTier||/^legacy\s+(token|ticket)$/i.test(token.name||'')||/\bgc\s*(token|ticket)\b/i.test(token.name||''))return 0;
 const name=String(token.name||'').toLowerCase();
 if(!(token.type==='TOKEN'||token.tokenType||['rare candy','common candy'].includes(name)||(!token.type&&catalog.list.some(d=>d.name.toLowerCase()===name))))return 0;
 return require('./token-value.js').listedValue(token,require('./token-shop-data.js'));
}
function apply(game,c,now){
 const s=game.state,session=s.actionServiceSessions?.find(v=>v.locationId==='graveyard'&&v.playerId===c.playerId&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active'),operation=timing.actionDecisionContext(s).operation;
 if(timing.phaseFor(s)!=='action'||!session?.sacrificeLocked||session.pendingEffectId||operation?.linkedFeatureSessionId!==session.id||operation.playerId!==c.playerId||session.rites?.some(r=>!['resolved','negated','canceled'].includes(r.status)))throw Error('Finish all Rites before removing Tokens.');
 if(![c.ownerId,c.tokenId].every(v=>typeof v==='string'&&v.length&&v.length<=160))throw Error('Choose a Token owner and instance.');
 const owner=s.players.find(p=>p.id===c.ownerId),actor=s.players.find(p=>p.id===c.playerId),token=owner?.inventory?.find(t=>t.id===c.tokenId),cost=value(token);
 const available=Number(session.destroyValue)-Number(session.spentValue||0),robbery=Number(session.robberyRemaining||0);
 if(!cost||!Number.isFinite(available)||available<cost||!Number.isSafeInteger(robbery)||robbery<0)throw Error('That Token is unavailable or exceeds remaining Destroy Value.');
 const options={state:s,series:s.series,gym:Number(s.gym),phase:'action',seriesOrder:['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'],keyForSpecies:identity.pokemonRuleKey,now,makeId:()=>randomUUID()};
 if(effects.playerHasStickyHold(s,owner.id,options)||effects.playerHasActiveSafeguard(s,owner.id,robbery?'tokenSteal':'tokenDestroy',options))throw Error('That player is protected from this Token removal.');
 const protection=effects.opposingPlayerEffectReason(s,actor.id,owner.id);if(protection)throw Error(protection);
 if(require('./class-cold-storage-protection').blocks(s,token,robbery?'tokenSteal':'tokenDestroy'))throw Error('Cold Storage protects this exact Token.');
 const beforeStatuses=structuredClone(s.lingeringStatuses||[]);
 const beforeSession=structuredClone(session),players=[...new Set([owner.id,actor.id])].map(id=>({id,inventory:structuredClone(s.players.find(p=>p.id===id).inventory||[])}));
 const counter=require('./class-presence-counter'),presenceBefore=counter.snapshots(s);
 const guardian=owner.id!==actor.id&&require('./universal-defense').protectTrainer(s,owner.id,c.requestId,now,c.guardianChoices);
 const presence=!guardian&&owner.id!==actor.id&&require('./class-presence-choice').protectPlayers(s,[owner.id],c.presenceChoices||{}).includes(owner.id);
 const prevented=guardian||presence;
 if(!prevented)owner.inventory=owner.inventory.filter(t=>t.id!==token.id);if(robbery){if(!prevented)(actor.inventory||=[]).unshift(token);session.robberyRemaining--;}
 session.spentValue=Number(session.spentValue||0)+cost;if(!prevented)(session.destroyedTokens||=[]).push({id:token.id,name:token.name,ownerId:owner.id,value:cost,stolen:robbery>0});
 const item=(guardian?'Guardian Angel protected ':presence?'Untouchable protected ':robbery?'Stole ':'Destroyed ')+token.name+' · $'+cost;session.results.push(item);
 const id=randomUUID();(s.log||=[]).unshift({id,playerId:actor.id,player:actor.name,action:'graveyard',category:'action',type:'graveyard-token-removal',item,series:s.series,gym:s.gym,phase:'action',timestamp:now,actionServiceSessionId:session.id,actionVisitId:session.actionVisitId,undoable:true,undoData:{actionType:'undoGraveyardToken',playerId:actor.id}});
 const [payment]=prevented?[]:require('./insurance-fraud').award(s,s,{id,actorPlayerId:actor.id,phase:'action'},[owner.id],now);
 (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,presencePatches:counter.patches(s,presenceBefore),type:'undoGraveyardToken',playerId:actor.id,sessionId:session.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',...(payment?{payment:structuredClone(payment)}:{}),beforeStatuses,afterStatuses:structuredClone(s.lingeringStatuses||[]),beforeSession,afterSession:structuredClone(session),beforePlayers:players,afterPlayers:players.map(p=>({id:p.id,inventory:structuredClone(s.players.find(v=>v.id===p.id).inventory||[])}))});
}
function reason(game,d){
 const conflict=require('./class-rival-infamy').reason(game.state,d.infamy);
 if(conflict)return conflict;
 if((d.presencePatches||[]).some(row=>!require('./class-presence-counter').matches(game.state,row)))return 'Undo later Presence use or Class changes first.';
 if(d.payment){
  const owner=game.state.players.find(p=>p.id===d.payment.playerId);
  const latest=game.state.moneyLedger?.find(row=>row.playerId===d.payment.playerId&&!row.undone);
  if(owner?.balance!==d.payment.balanceAfter||!equal(latest,d.payment))return 'Undo later Insurance Fraud or recipient balance changes first.';
 }
 return (d.afterStatuses&&!equal(game.state.lingeringStatuses||[],d.afterStatuses))||!equal(game.state.actionServiceSessions?.find(v=>v.id===d.sessionId),d.afterSession)||d.afterPlayers.some(p=>!equal(game.state.players.find(v=>v.id===p.id)?.inventory||[],p.inventory))?'Undo later Graveyard or inventory changes first.':'';
}
function reverse(game,d){const s=game.state;
 const blocked=reason(game,d);if(blocked)throw Error(blocked);
 for(const row of d.presencePatches||[])require('./class-presence-counter').restore(s,row);
 if(d.payment){
  const blocked=reason(game,d);if(blocked)throw Error(blocked);
  s.players.find(p=>p.id===d.payment.playerId).balance=d.payment.balanceBefore;
  s.moneyLedger=s.moneyLedger.filter(row=>row.id!==d.payment.id);
 }
 require('./class-rival-infamy').restore(s,d.infamy);
 if(d.beforeStatuses)s.lingeringStatuses=structuredClone(d.beforeStatuses);s.actionServiceSessions[s.actionServiceSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);for(const p of d.beforePlayers)s.players.find(v=>v.id===p.id).inventory=structuredClone(p.inventory);}
module.exports={apply,reason,reverse,value};
