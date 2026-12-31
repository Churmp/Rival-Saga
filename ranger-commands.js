'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util'),authority=require('./room-authority.js'),timing=require('./provisional-declaration-runtime.js');
function execute(game,userId,c,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to use Ranger Base.');
 if(!authority.gameplayTrainerIds(game,userId).includes(c.playerId))return fail(403,"Only the Trainer's account can use Ranger Base.");
 if(!['start','permit','reserve','rental','adaptive'].includes(c.command)||Object.keys(c).some(k=>!['command','playerId','mechanic','optionId','requestId','expectedVersion','clientId','passId'].includes(k))||(c.passId!==undefined && (c.command!=='start' || typeof c.passId!=='string' || !c.passId || c.passId.length>160))||![c.playerId,c.requestId].every(v=>typeof v==='string'&&v.length&&v.length<=160))return fail(400,'Invalid Ranger command.');
 const fingerprint=JSON.stringify([c.command,c.playerId,...(c.passId?[c.passId]:[]),c.mechanic||'',c.optionId||'']),prior=game.rangerVisitReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload the current game before using Ranger Base.');
 const next=structuredClone(game);
 try{
   if(c.command==='start'){
     require('./ranger-visit.js').start(next,c.playerId,now,c.passId);
     const decision=next.undoFoundation.decisions.at(-1);
     if(decision.afterGym.playerVisits[c.playerId].at(-1).rangerAuthority)
       require('./class-actor-roles').commit(game,next,c.playerId,'ranger.ranger-authority',decision);
   }else purchase(next,c,now);
 }catch(error){return fail(409,error.message);}
 (next.rangerVisitReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function purchase(game,c,now){
 const s=game.state,p=s.players.find(p=>p.id===c.playerId),v=s.actionServiceSessions?.find(v=>v.locationId==='ranger-base'&&v.playerId===p.id&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active'),op=timing.actionDecisionContext(s).operation;
 if(timing.phaseFor(s)!=='action'||!v||op?.linkedFeatureSessionId!==v.id||op.playerId!==p.id)throw Error('An active Ranger Base visit is required.');
 const offer={tera:{name:'Tera Permit',price:2000},'z-move':{name:'Z-Move Permit',price:2000},mega:{name:'Mega Permit',price:3000}}[c.mechanic];
 if(c.command==='permit'&&!offer)throw Error('Choose a listed Field Permit.');
 if(c.command==='reserve'&&require('./team-rule-context').gymPartyModifier(s,'long-match'))throw Error('Long Match fields all eight Party members.');
 if(c.command==='reserve'&&require('./team-rule-context').gymPartyModifier(s,'late-registration'))throw Error('Late Registration already sets the six-Pokémon Battle Lineup for this Gym.');
 if(c.command==='reserve'&&require('./team-rule-context.js').reserveRegistration(s,p.id))throw Error('Reserve is already registered this Gym.');
 if(c.command==='adaptive'&&require('./private-gameplay-delivery.js').reportVisits(s,p.id).some(v=>v.adaptiveLoadout))throw Error('Adaptive Loadout is already registered this Gym.');
 let rentalOption;
 if(c.command==='rental'){
  if(s.actionServiceSessions.some(v=>v.locationId==='ranger-base'&&v.playerId===p.id&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.rental))throw Error('A rental is already assigned this Gym.');
  const gym=timing.actionGymState(s);require('./ranger-visit.js').ensureRentalPool(game,gym);
  const personal=require('./ranger-visit').scoutOption(game,p.id);
  rentalOption=personal && personal.id===c.optionId ? personal : gym.rentalPool.find(o=>o.id===c.optionId);if(!rentalOption)throw Error('Choose a listed rental.');
 }
 const forms=require('./team-form-rules.js');
 const listedPrice=c.command==='adaptive'?1500:c.command==='rental'?Math.min(5000,1000+500*Math.max(0,forms.tierIndex(forms.gymNaturalTier(s)))):c.command==='reserve'?3000:offer.price,name=c.command==='adaptive'?'Adaptive Loadout':c.command==='rental'?'Rental: '+rentalOption.name:c.command==='reserve'?'Reserve Registration':offer.name;
 const freeFieldService=v.rangerMobilization&&!v.freeFieldServiceUsed;
 const facilities=require('./modifier-facilities');
 const basePrice=freeFieldService?0:require('./temporary-vending-rules.js').rangerFieldPrice(s,p.id,listedPrice,v),priceQuote=facilities.visitPrice(s,v,basePrice),price=priceQuote.finalPrice;
 if(!Number.isFinite(p.balance)||Math.max(0,p.balance)<price)throw Error('Insufficient funds.');
 const beforeSession=structuredClone(v),beforeBalance=p.balance;p.balance-=price;
 const ledger={id:randomUUID(),playerId:p.id,amount:-price,direction:'spend',sourceType:'ranger-base',sourceLabel:name,actionVisitId:v.actionVisitId,series:s.series,gym:s.gym,phase:'action',timestamp:now,balanceBefore:beforeBalance,balanceAfter:p.balance,...facilities.paymentEvidence(priceQuote)};(s.moneyLedger||=[]).unshift(ledger);
 let permitId;
 if(c.command==='rental'){
  const identity=require('./pokemon-identity.js'),name=rentalOption.name;
  const start=require('./pokemon-acquisition-record').startingFields(name,s.series,now);
  const pokemon={id:'rental-'+v.id,...start,acquiredSpeciesName:name,acquiredSpeciesId:identity.normalizePokemonApiName(name),trainerId:p.id,ownerId:p.id,status:'Active',rosterType:'Active',rental:true,source:'Ranger Rental',sourceTier:rentalOption.tier,acquisitionTier:rentalOption.tier,rentalSeries:s.series,rentalGym:Number(s.gym),buffs:[],nerfs:[],effectBuffs:[],chosenSpriteKey:identity.normalizePokemonApiName(start.name),spriteUrl:''};
  v.rental={optionId:c.optionId,pokemon,purchasedAt:now};
 }else if(c.command==='adaptive')v.adaptiveLoadout={purchasedAt:now};else if(c.command==='reserve')v.reserveRegistration={purchasedAt:now};else{permitId=randomUUID();(v.permits||=[]).push({id:permitId,mechanic:c.mechanic,status:'active'});}
 if(freeFieldService)v.freeFieldServiceUsed=true;
 v.purchases.push({name,paid:price,freeFieldService,...(permitId?{permitId}:{}),ledgerEntryId:ledger.id});v.results.push(c.command==='adaptive'?'Adaptive Loadout: submit two legal sets for one Pokémon in Teambuilder. Choose one privately before each Rival Battle.':c.command==='rental'?'Rented '+rentalOption.name+' for this Gym; normal team-building rules apply':c.command==='reserve'?'Reserve registered: bring and reveal seven Pokémon; choose your battle six before the first Rival Battle.':name+': one temporary permission for this Battle Phase');
 const id=randomUUID();(s.log||=[]).unshift({id,playerId:p.id,player:p.name,action:'ranger-base',category:'action',type:'ranger-purchase',item:name,series:s.series,gym:s.gym,phase:'action',timestamp:now,actionServiceSessionId:v.id,actionVisitId:v.actionVisitId,undoable:true,undoData:{actionType:'undoRangerPurchase',playerId:p.id}});
 (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoRangerPurchase',playerId:p.id,sessionId:v.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',beforeSession,afterSession:structuredClone(v),beforeBalance,afterBalance:p.balance,ledger,teamBefore:structuredClone(s.battleTeams||{}),builderBefore:structuredClone(s.teambuilder||{})});
}
function reason(game,d){const s=game.state;return !equal(s.actionServiceSessions?.find(v=>v.id===d.sessionId),d.afterSession)||s.players.find(p=>p.id===d.playerId)?.balance!==d.afterBalance||!equal(s.moneyLedger?.find(l=>l.id===d.ledger.id),d.ledger)||!equal(s.battleTeams||{},d.teamBefore)||!equal(s.teambuilder||{},d.builderBefore)?'Undo later Ranger, balance or team changes first.':'';}
function reverse(game,d){const s=game.state;s.actionServiceSessions[s.actionServiceSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);s.players.find(p=>p.id===d.playerId).balance=d.beforeBalance;s.moneyLedger=s.moneyLedger.filter(l=>l.id!==d.ledger.id);}
function snapshotConflict(game,incoming){
 if(!authority.linked(game))return '';
 for(const [key,gym] of Object.entries(game.state?.actionPhaseState?.selections||{})){
  if(gym.rentalPool?.length&&!equal(gym.rentalPool,incoming.actionPhaseState?.selections?.[key]?.rentalPool))return 'Saved Ranger rental pools cannot be changed by browser saves.';
 }
 for(const [key,gym] of Object.entries(incoming.actionPhaseState?.selections||{})){
  if(gym.rentalPool?.length&&!game.state?.actionPhaseState?.selections?.[key]?.rentalPool?.length)return 'Rental pools must initialize on the server.';
 }
 const oldSessions=game.state?.actionServiceSessions||[],newSessions=incoming.actionServiceSessions||[];
 for(const old of oldSessions.filter(v=>v.locationId==='ranger-base')){
  if(newSessions.filter(v=>v.id===old.id).length!==1)return 'Ranger visit IDs must remain unique.';
  const next=newSessions.find(v=>v.id===old.id);
  if(!next||['locationId','playerId','series','gym','actionVisitId','serverOwned','passAssignmentId','cityGrantId','rangerContract','rangerMobilization','modifierInstanceId','freeFieldServiceUsed','permits','reserveRegistration','rental','adaptiveLoadout','purchases','results'].some(k=>!equal(old[k],next[k])))return 'Ranger visits and permissions require server commands.';
  if(['status','actionOperationReady','actionOperationFinishedAt','completedAt'].some(k=>!equal(old[k],next[k])))return 'Finish Ranger through server commands.';
  const linked=s=>{const gym=Object.values(s.actionPhaseState?.selections||{}).find(g=>g.series===old.series&&Number(g.gym)===Number(old.gym));return {action:gym?.playerVisits?.[old.playerId]?.find(v=>v.id===old.actionVisitId),operation:gym?.actionOperations?.find(o=>o.visitId===old.actionVisitId)};};
  if(!equal(linked(game.state),linked(incoming)))return 'Ranger Action records require server commands.';
 }
 if(game.state?.players?.length&&newSessions.some(v=>v.locationId==='ranger-base'&&!oldSessions.some(old=>old.id===v.id&&old.locationId==='ranger-base')))return 'Start Ranger through its server command.';
 return '';
}
module.exports={execute,reason,reverse,snapshotConflict};
