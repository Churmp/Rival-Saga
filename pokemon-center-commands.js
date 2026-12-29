"use strict";
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const authority=require('./room-authority.js'),timing=require('./provisional-declaration-runtime.js');
const forms=require('./team-form-rules.js'),tiers=require('./pokemon-balance-tiers.js'),identity=require('./pokemon-identity.js');
const balance=require('./action-phase-balance.js');
let evolutionCatalog;
const series=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
const fields=['balance','inventory','pokemonCenterCredit','pokemon','pokemonIds'];
const pick=p=>Object.fromEntries(fields.filter(k=>Object.hasOwn(p,k)).map(k=>[k,structuredClone(p[k])]));
const sessionFields=['restorationCredit','platinumImmunityUsed','centerCredit','restorationUsed','restoredPokemonIds','restoredPokemonNames','emergencyImmunityBought','emergencyImmunityCount','emergencyImmunityBoughtAt','tokenIds','tokenNames','ledgerEntryIds','moneyChanges','services'];
const selected=s=>Object.fromEntries(sessionFields.filter(k=>Object.hasOwn(s,k)).map(k=>[k,structuredClone(s[k])]));
const fail=(status,error)=>({ok:false,status,error});
function execute(game,userId,c,now){
 if(!userId)return fail(401,'Sign in to use Pokémon Center.');
 if(!authority.gameplayTrainerIds(game,userId).includes(c.playerId))return fail(403,"Only the Trainer's account can use this service.");
 if(!['start','restore','immunity','treat'].includes(c.command)||Object.keys(c).some(k=>!['command','playerId','pokemonId','targetId','treatmentType','requestId','expectedVersion','clientId','passId'].includes(k))||![c.playerId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=160)
   ||(c.passId!==undefined && (c.command!=='start' || typeof c.passId!=='string' || !c.passId || c.passId.length>160))
   ||(c.command==='restore'&&(typeof c.pokemonId!=='string'||!c.pokemonId||c.pokemonId.length>160)))return fail(400,'Invalid Center command.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.pokemonId||'',c.targetId||'',c.treatmentType||'',...(c.passId?[c.passId]:[])]);
 const prior=game.centerReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload the current game before using this service.');
 const next=structuredClone(game),s=next.state,player=s.players.find(p=>p.id===c.playerId);
 if(c.command==='start'){
  try { require('./pokemon-center-visit.js').start(next,c.playerId,now,c.passId); } catch(error){return fail(409,error.message);}
  (next.centerReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
 }
 const session=s.pokemonCenterSessions?.find(v=>v.playerId===player.id&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active');
 const operation=timing.actionDecisionContext(s).operation;
 if(timing.phaseFor(s)!=='action'||!session||operation?.linkedFeatureSessionId!==session.id||operation.playerId!==player.id)return fail(409,'An active Pokémon Center visit is required.');
 if(c.command==='treat'){
  try{require('./pokemon-center-treatment.js').treat(next,player,session,c,now);}catch(error){return fail(409,error.message);}
  (next.centerReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
 }
 const beforeSession=selected(session),beforePlayer=pick(player);
 const facilities=require('./modifier-facilities');
 const rescue=c.command==='restore' && facilities.active(s,'rescue-week');
 const freeImmunity=c.command==='immunity'&&session.centerPlatinum&&!session.platinumImmunityUsed;
 let pokemon,beforePokemon,baseCost;
 const count=Number(session.emergencyImmunityCount??(session.emergencyImmunityBought?1:0));
 if(c.command==='restore'){
  pokemon=s.pokemonRecords?.find(p=>p.id===c.pokemonId&&p.trainerId===player.id);
  if(pokemon?.releasedByEffectId && s.interactionEvents?.some(event=>event.status==='open'&&event.sourceType==='vulture-choice'
    && event.payload?.releaseId===pokemon.releasedByEffectId && event.payload.releasedIds.includes(pokemon.id)))
    return fail(409,'Finish the pending release recovery before restoring this Pokémon.');
  if(!pokemon||pokemon.unrecoverable||!(pokemon.status==='Released'||pokemon.rosterType==='Released')||pokemon.releaseReason==='Graveyard'
   ||s.graveyardSessions?.some(v=>v.status!=='undone'&&v.releasedPokemonIds?.includes(pokemon.id))||!pokemon.releasedSeries||!Number.isFinite(Number(pokemon.releasedGym)))return fail(409,'This Pokémon is not eligible for restoration.');
  const start=series.indexOf(pokemon.releasedSeries),end=series.indexOf(s.series),releasedGym=Number(pokemon.releasedGym);
  if(start<0||end<0||!Number.isInteger(releasedGym)||releasedGym<1||releasedGym>9)return fail(409,'Invalid release timing.');
  const distance=(end-start)*9+Number(s.gym)-releasedGym;
  if(distance<0||distance>1)return fail(409,'Only current or previous Gym releases can be restored.');
  const map=forms.buildTierMap({...tiers,overrides:s.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:v=>String(v)});
  evolutionCatalog ||= forms.createCatalog(require('./pokemon-build-data'),{key:identity.teambuilderDataKey,apiName:identity.normalizePokemonApiName,displayName:String});
  const runtime=forms.createBattleForms({getState:()=>s,catalog:evolutionCatalog,key:identity.teambuilderDataKey,
    tier:name=>map[identity.getPokemonIndexKey(name)]?.balanceTier});
  baseCost=balance.restorationPrice(runtime.restorationTier(pokemon)).cost;
  if(!baseCost)return fail(409,'A supported Battle Tier is required to price restoration.');
  if(rescue)baseCost/=2;
  beforePokemon=structuredClone(pokemon);
 }else{
  if(!Number.isSafeInteger(count)||count<0)return fail(409,'Invalid immunity purchase count.');
  baseCost=freeImmunity?0:4000+2000*count;
 }
 const credit=Number(session.centerCredit||0);
 if(!Number.isFinite(credit)||credit<0||!Number.isFinite(player.balance))return fail(409,'Invalid Center credit or balance.');
 const restorationCredit=Number(session.restorationCredit||0);
 if(!Number.isFinite(restorationCredit)||restorationCredit<0)return fail(409,'Invalid restoration credit.');
 const quote=require('./temporary-vending-rules.js').centerQuote(session,baseCost,c.command==='restore');
 const price=facilities.visitPrice(s,session,quote.finalCost),{discount,restorationDiscount}=quote,paid=price.finalPrice;
 if(rescue)price.modifierIds.unshift(rescue.id);
 if(paid>0&&player.balance<paid)return fail(409,'Insufficient funds for this service.');
 const balanceBefore=player.balance;player.balance-=paid;session.centerCredit=credit-discount;player.pokemonCenterCredit=session.centerCredit;
 if(restorationDiscount)session.restorationCredit=restorationCredit-restorationDiscount;
 const ledger={id:randomUUID(),playerId:player.id,amount:-paid,direction:'spend',sourceType:'pokemon-center',sourceLabel:c.command==='restore'?'Pokemon Center Restoration':'Pokemon Center Emergency Immunity',
  actionVisitId:session.actionVisitId,series:s.series,gym:s.gym,phase:'action',timestamp:now,balanceBefore,balanceAfter:player.balance,...facilities.paymentEvidence(price)};
 (s.moneyLedger||=[]).unshift(ledger);(session.ledgerEntryIds||=[]).push(ledger.id);(session.moneyChanges||=[]).push({amount:-paid,direction:'spend',ledgerEntryId:ledger.id,sourceType:'pokemon-center'});
 let item,insurancePayment;
 if(pokemon){
  pokemon.status='Active';pokemon.rosterType='Active';session.restorationUsed=true;
  if(Object.hasOwn(pokemon,'rosterStatus'))pokemon.rosterStatus='active';
  (session.restoredPokemonIds||=[]).push(pokemon.id);(session.restoredPokemonNames||=[]).push(pokemon.name);
 require('./team-rule-context.js').syncOwnershipLists(s,player.id);
  [insurancePayment]=require('./insurance-fraud').applyRosterEntry(s,pokemon,now);
  item=`Restored ${pokemon.name}. Spent $${paid}.`;
 }else{
  const token={id:randomUUID(),name:'Emergency Immunity Token',type:'TOKEN',tokenType:'immunity',tokenDefinitionId:'immunity',tier:'Pokemon Center',price:0,source:'Pokemon Center',awardedAt:now,
   temporary:true,expiresAtSeries:s.series,expiresAtGym:Number(s.gym),sourceActionVisitId:session.actionVisitId};
  (player.inventory||=[]).unshift(token);session.emergencyImmunityBought=true;session.emergencyImmunityCount=count+(freeImmunity?0:1);session.emergencyImmunityBoughtAt=now;
  if(freeImmunity)session.platinumImmunityUsed=true;
  (session.tokenIds||=[]).push(token.id);(session.tokenNames||=[]).push(token.name);item=`Bought Emergency Immunity Token. Spent $${paid}.`;
 }
 (session.services||=[]).push({type:pokemon?'pokemon-restoration':'emergency-immunity',detail:item});
 const id=randomUUID();(s.log||=[]).unshift({id,playerId:player.id,player:player.name,action:'pokemon',category:'action',type:'center-command',item,series:s.series,gym:s.gym,phase:'action',timestamp:now,
  pokemonCenterSessionId:session.id,actionVisitId:session.actionVisitId,undoable:true,undoData:{actionType:'undoCenterService',playerId:player.id}});
 (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoCenterService',playerId:player.id,sessionId:session.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',
  beforeSession,afterSession:selected(session),beforePlayer,afterPlayer:pick(s.players.find(p=>p.id===player.id)),pokemonId:pokemon?.id||'',beforePokemon,afterPokemon:pokemon?structuredClone(pokemon):null,...(insurancePayment?{insurancePayment}:{}),ledger});
 if(c.command==='restore')require('./acquisition-history').record(game,next,'center-restoration',next.undoFoundation.decisions.at(-1));
 (next.centerReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){const s=game.state;return s.pokemonCenterSessions?.find(v=>v.id===d.sessionId)?.status!=='active'|| !equal(selected(s.pokemonCenterSessions?.find(v=>v.id===d.sessionId)||{}),d.afterSession)||!equal(pick(s.players.find(p=>p.id===d.playerId)||{}),d.afterPlayer)
 ||(d.insurancePayment&&!equal(s.moneyLedger?.find(l=>l.id===d.insurancePayment.id),d.insurancePayment))||(d.pokemonId&&!equal(s.pokemonRecords.find(p=>p.id===d.pokemonId),d.afterPokemon))||!equal(s.moneyLedger?.find(l=>l.id===d.ledger.id),d.ledger)?'Undo later Center, roster or balance changes first.':'';}
function reverse(game,d){const s=game.state,p=s.players.find(p=>p.id===d.playerId),v=s.pokemonCenterSessions.find(v=>v.id===d.sessionId);
 for(const k of fields)delete p[k];Object.assign(p,structuredClone(d.beforePlayer));for(const k of sessionFields)delete v[k];Object.assign(v,structuredClone(d.beforeSession));
 if(d.pokemonId)s.pokemonRecords[s.pokemonRecords.findIndex(p=>p.id===d.pokemonId)]=structuredClone(d.beforePokemon);s.moneyLedger=s.moneyLedger.filter(l=>l.id!==d.ledger.id&&l.id!==d.insurancePayment?.id);
}
function snapshotConflict(game,incoming){
 if(!authority.linked(game))return '';
 const protectedFields=['restorationCredit','platinumImmunityUsed','centerCredit','services','removedStatuses','freeTreatmentTypes','freeTreatmentUsed','freeCurseCleanseUsed','freeTreatmentCount','ledgerEntryIds','moneyChanges','tokenIds','tokenNames','restorationUsed','restoredPokemonIds','restoredPokemonNames','emergencyImmunityBought','emergencyImmunityCount','emergencyImmunityBoughtAt'];
 for(const old of game.state?.pokemonCenterSessions||[]){const next=incoming.pokemonCenterSessions?.find(v=>v.id===old.id);
  if(old.serverOwned && next){
   if(['playerId','series','gym','actionVisitId','serverOwned','passAssignmentId','cityGrantId','centerPlatinum','fullService','centerSubsidy','modifierInstanceId','freeTreatmentLimit','paidTreatmentPrice','carePackageGranted','carePackageLevel','status','actionOperationReady','actionOperationFinishedAt','completedAt'].some(k=>!equal(old[k],next[k])))return 'Center visit identity, Care Packages and completion are server-owned.';
   const linked=state=>{const gym=Object.values(state.actionPhaseState?.selections || {}).find(g=>g.series===old.series && Number(g.gym)===Number(old.gym));return {action:gym?.playerVisits?.[old.playerId]?.find(v=>v.id===old.actionVisitId),operation:gym?.actionOperations?.find(o=>o.visitId===old.actionVisitId)};};
   if(!equal(linked(game.state),linked(incoming)))return 'Center Action records require server commands.';
  }
  if(!next||protectedFields.some(k=>!equal(old[k],next[k])))return 'Center restoration and immunity must use server commands or host undo.';
 }
 if(game.state?.players?.length && (incoming.pokemonCenterSessions || []).some(v=>!(game.state.pokemonCenterSessions || []).some(old=>old.id===v.id)))return 'Start Center through its server command.';
 return '';
}
module.exports={execute,reason,reverse,snapshotConflict};
