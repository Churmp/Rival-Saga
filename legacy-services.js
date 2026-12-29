'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const timing=require('./provisional-declaration-runtime.js'),roster=require('./legacy-roster.js');
function checkpoint(s,playerId,sessionId){return {inventory:structuredClone(s.players.find(p=>p.id===playerId).inventory||[]),pokemon:structuredClone((s.pokemonRecords||[]).filter(p=>p.trainerId===playerId)),session:structuredClone(s.actionServiceSessions.find(v=>v.id===sessionId)),gym:structuredClone(timing.actionGymState(s)),teams:structuredClone(s.battleTeams||{}),builder:structuredClone(s.teambuilder||{})};}
function references(value,ids,s){if(!value||typeof value!=='object')return false;if(value.series&&value.gym&&(value.series!==s.series||Number(value.gym)!==Number(s.gym)))return false;return ids.includes(value.pokemonRecordId)||ids.includes(value.rosterInstanceId)||Object.values(value).some(v=>references(v,ids,s));}
function pay(s,p,cost,now){
 const runtime=require('./token-inventory-runtime.js');
 const available=(p.inventory||[]).filter(i=>require('./legacy-ticket.js').isTicket(i)&&typeof i.id==='string'&&!i.reserved&&!i.consumed&&i.status!=='unavailable'&&runtime.itemAvailability(i,{state:s,playerId:p.id,series:s.series,gym:s.gym,phase:'action',seriesOrder:s.seriesOrder||[],now}).ok);
 if(available.length<cost)throw Error('Not enough available Legacy Tickets.');
 const spent=available.slice(0,cost);if(new Set(spent.map(i=>i.id)).size!==cost||spent.some(i=>p.inventory.filter(other=>other.id===i.id).length!==1))throw Error('Legacy Ticket identities must be unique.');
 p.inventory=p.inventory.filter(i=>!spent.some(t=>t.id===i.id));return structuredClone(spent);
}
const lucky=require('./perk-lucky-break');
const {commands:luckyCommands,compare}=require('./legacy-lucky-break');
function offerKey(s,v,op){
  const suffix=require('./modifier-action-rules').freeVisitReplaySuffix(timing.actionGymState(s),v.playerId,v.actionVisitId);
  return JSON.stringify([s.series,Number(s.gym),v.playerId,op.actionNumber,...suffix]);
}
function luckyOffers(game,controlled){
  return (game.state.actionServiceSessions||[]).filter(v=>v.locationId==='legacy-access'&&v.status==='active'&&
    controlled.includes(v.playerId)&&v.selection?.luckyBreak?.stage==='comparing').map(v=>({
      sessionId:v.id,rerollId:game.legacyReplay?.[v.selection.luckyBreak.key]
    }));
}
function apply(game,c,now){
 let s=game.state;const p=s.players.find(p=>p.id===c.playerId),op=timing.actionDecisionContext(s).operation;
 const v=s.actionServiceSessions?.find(v=>v.id===op?.linkedFeatureSessionId&&v.locationId==='legacy-access'&&v.playerId===c.playerId&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active');
 if(!p||!v||op.playerId!==p.id||timing.phaseFor(s)!=='action'||timing.blockingActivity(s))throw Error('An active Legacy Access visit is required.');
 const comparing=luckyCommands.includes(c.command);
 if(!comparing&&v.selection?.luckyBreak?.stage==='comparing')throw Error('Finish Lucky Break before choosing your retrieval.');
 if(v.selection?.resolved|| (v.selection&&c.command!=='choose'&&!comparing))throw Error('Finish or undo the selected Legacy service first.');
 let insurancePayment,luckyMessage;
 const before=checkpoint(s,p.id,v.id);
 if(comparing){
  if(v.selection?.kind!=='random')throw Error('Start Random Retrieval first.');
  compare(game,v.selection,c,roster.eligibleBattleBox(s,p.id),offerKey(s,v,op));
  luckyMessage=c.command==='lucky-break'?'Used Lucky Break on Random Retrieval.':'Kept a Lucky Break result for Random Retrieval.';
 }else if(c.command==='random'){
  const key=offerKey(s,v,op);game.legacyReplay||={};
  const previous=game.legacyReplay[key] || [];
  const ids=roster.randomOffer(s,p.id,undefined,previous);
  const tickets=pay(s,p,1,now);
  if(ids.length>previous.length)game.legacyReplay[key]=ids;
  v.selection={kind:'random',offerIds:structuredClone(ids),tickets,resolved:false};
  if(lucky.availableForPlayer(s,p.id)&&roster.eligibleBattleBox(s,p.id).length>ids.length)v.selection.luckyEligible=true;
 }else{
  if(c.command==='choose'&&(!v.selection||v.selection.kind!=='random'||!v.selection.offerIds.includes(c.pokemonId)))throw Error('Choose one of the saved Legacy offers.');
  const ids=[c.pokemonId,...(c.command==='transfer'?[c.outgoingId]:[])],key=require('./private-gameplay-delivery.js').gymKey(s);
  if([s.teambuilder,s.battleTeams?.[key],game.serverLockedTeams?.[key]].some(value=>references(value,ids,s)))throw Error('Remove these Pokémon from current team selections first.');
  const changed=c.command==='transfer'?roster.transfer(s,p.id,c.pokemonId,c.outgoingId):roster.retrieve(s,p.id,c.pokemonId);
  // The pure transition is validated before payment and preserves all unrelated state.
  s.pokemonRecords=changed.pokemonRecords;
  if(c.useBill){
    if(!require('./perk-runtime').billTransferAvailable(s,p.id))throw Error('Bill is unavailable for this Gym.');
    v.selection={kind:'transfer',tickets:[],perkId:'bill'};
  }else if(c.command!=='choose')v.selection={kind:c.command,tickets:pay(s,p,c.command==='direct'?2:1,now)};
  Object.assign(v.selection,{pokemonId:c.pokemonId,...(c.outgoingId?{outgoingId:c.outgoingId}:{}),resolved:true,resolvedAt:now});
  require('./team-rule-context.js').syncOwnershipLists(s,p.id);
  const gym=timing.actionGymState(s);op.status='completed';op.completedAt=now;op.completionReason='legacy-service-resolved';
  gym.destinationCommit.status=timing.DESTINATION_STATES.COMPLETED;gym.destinationCommit.completedAt=now;gym.activeActionOperationId='';
  gym.playerVisits[p.id].find(a=>a.id===v.actionVisitId).actionOperationStatus='completed';
  if(c.command==='direct'||c.command==='choose'){
    [insurancePayment]=require('./insurance-fraud').applyRosterEntry(s,s.pokemonRecords.find(record=>record.id===c.pokemonId),now);
  }
  v.status='completed';v.completedAt=now;
 }
 const id=randomUUID();(s.log||=[]).unshift({id,playerId:p.id,player:p.name,action:'phase',category:'action',type:'legacy-'+c.command,item:luckyMessage||(c.useBill?'Legacy Transfer with Bill · 0 Tickets':'Legacy '+c.command),series:s.series,gym:s.gym,phase:'action',timestamp:now,actionServiceSessionId:v.id,undoable:true,undoData:{actionType:'undoLegacyService',playerId:p.id}});
 (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoLegacyService',playerId:p.id,sessionId:v.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',before,after:checkpoint(s,p.id,v.id),...(insurancePayment?{insurancePayment:structuredClone(insurancePayment)}:{})});
}
function comparableBuilder(builder){
 const result=structuredClone(builder||{});
 for(const [id,builds] of Object.entries(result.buildsByPlayerId||{})){
  if(Array.isArray(builds)&&!builds.length&&!result.activeBuildByPlayerId?.[id]){
   delete result.buildsByPlayerId[id];
   if(result.selectedSlotByPlayerId?.[id]===0)delete result.selectedSlotByPlayerId[id];
   if(equal(result.inspectorByPlayerId?.[id],{mode:'moves',moveIndex:0}))delete result.inspectorByPlayerId[id];
  }
 }
 return result;
}
function reason(game,d){
 const payment=d.insurancePayment;
 if(payment && (game.state.players.find(p=>p.id===d.playerId)?.balance!==payment.balanceAfter||!equal(game.state.moneyLedger?.find(r=>r.id===payment.id),payment)))return 'Reverse later Insurance Fraud payments or spending first.';
 const actual=checkpoint(game.state,d.playerId,d.sessionId),expected=structuredClone(d.after);if(expected.gym.destinationCommit?.status===timing.DESTINATION_STATES.COMPLETED&&!actual.gym.destinationCommit)expected.gym.destinationCommit=actual.gym.destinationCommit;actual.builder=comparableBuilder(actual.builder);expected.builder=comparableBuilder(expected.builder);return equal(actual,expected)?'':'Undo later roster, inventory, team or Action changes first.';}

function reverse(game,d){const s=game.state,b=d.before,p=s.players.find(p=>p.id===d.playerId);if(d.insurancePayment){p.balance=d.insurancePayment.balanceBefore;s.moneyLedger=s.moneyLedger.filter(row=>row.id!==d.insurancePayment.id);}
 p.inventory=structuredClone(b.inventory);const old=new Map(b.pokemon.map(p=>[p.id,p]));s.pokemonRecords=s.pokemonRecords.map(p=>p.trainerId===d.playerId?structuredClone(old.get(p.id)):p);s.actionServiceSessions[s.actionServiceSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(b.session);const gym=timing.actionGymState(s);for(const key of Object.keys(gym))delete gym[key];Object.assign(gym,structuredClone(b.gym));require('./team-rule-context.js').syncOwnershipLists(s,d.playerId);}
module.exports={apply,reason,reverse,comparableBuilder,luckyCommands,luckyOffers};
