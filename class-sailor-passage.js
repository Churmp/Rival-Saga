'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const routeTools=require('./bug-route-commands');
const timing=require('./provisional-declaration-runtime');
const forms=require('./team-form-rules');
const {headings}=require('./class-sailor-voyage');
let catalog;

function pool(s,id,passageType,cap=forms.tierIndex(forms.gymNaturalTier(s))){
  catalog??=require('./versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
  return require('./random-acquisition-pool').filter(catalog.filter(row=>forms.tierIndex(row.battleTierLabel)<=cap&&(!passageType||row.types.includes(passageType))),s,id);
}
function options(game,id,copySource){
  const s=game.state;
  if(timing.phaseFor(s)!=='action'||!(copySource||require('./class-ability-source').forAbility(s,id,'sailor.treasure-island'))?.record||
    (s.interactionEvents||[]).some(require('./interaction-situation-lifecycle').isBlocking)||
    game.undoFoundation?.decisions?.some(d=>d.type==='undoRoutePassage'&&d.status==='available'&&
      d.playerId===id&&d.series===s.series&&Number(d.gym)===Number(s.gym)))return [];
  const offers=[];
  for(const route of s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[]){
    for(const r of route.encounterResults||[]){
      if(r.playerId!==id||r.status!=='unresolved'||r.premiumSelection||r.bugNet?.forced||r.encounterExpert||r.luckyBreak?.pending||r.dejaVu||r.secondChance)continue;
      const op=route.pendingEncounterOpportunities?.find(o=>o.opportunityId===r.opportunityId);
      if(!op?.voyage?.heading||op.voyage.gym!==s.gym||op.playerId!==id)continue;
      const record=routeTools.routeProducer(s,r.resultId);
      if(!record||Number(record.gym)!==Number(s.gym)||record.playerId!==id)continue;
      if(routeTools.encounterWindows(game,r.resultId).some(w=>w.status!=='decision'||w.revision!==r.currentRevision))continue;
      const available=new Set(pool(s,id).flatMap(p=>p.types));
      offers.push({playerId:id,resultId:r.resultId,heading:op.voyage.heading,types:headings.filter(t=>available.has(t))});
    }
  }
  return offers;
}
function execute(game,userId,c,now,copySource){
  const {playerId,requestId,resultId,passageType}=c;
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!userId||!require('./room-authority').gameplayTrainerIds(game,userId).includes(playerId))return fail('Only the encounter owner may Find a Passage.',403);
  if(c.command!=='find-passage'||Object.keys(c).some(k=>!['command','playerId','resultId','passageType','expectedVersion','requestId','clientId'].includes(k))||
    ![playerId,requestId,resultId,passageType].every(v=>typeof v==='string'&&v.length&&v.length<=160))return fail('Choose a Passage type.',400);
  const fingerprint=JSON.stringify([c.command,playerId,resultId,passageType]);
  const receipt=game.routeActionReceipts?.find(r=>r.id===requestId&&r.userId===userId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,game,duplicate:true,outcome:receipt.outcome}:fail('Request already used.');
  if(c.expectedVersion!==game.version||!options(game,playerId,copySource).some(o=>o.resultId===resultId&&o.types.includes(passageType)))
    return fail('Choose a current voyage result and an available type.');
  const s=game.state,key=JSON.stringify([s.series,s.gym,playerId,passageType]);
  const cap=forms.tierIndex(forms.gymNaturalTier(s));
  const candidates=pool(s,playerId,passageType,cap);
  const saved=game.sailorPassageReplay?.[key];
  const chosen=saved?candidates.find(p=>p.speciesId===saved):candidates[randomInt(candidates.length)];
  if(!chosen)return fail('Restore the original Passage result before replaying.');
  const next=structuredClone(game),id=randomUUID();
  (next.sailorPassageReplay||={})[key]=chosen.speciesId;
  const {result,route,routes}=routeTools.locate(next.state,resultId),producer=routeTools.routeProducer(s,resultId);
  routeTools.appendClassResult(result,chosen,{kind:'find-passage',playerId,passageType,cap});
  routes.revision++;
  for(const w of routeTools.encounterWindows(next,resultId))w.revision=result.currentRevision;
  const outcome={actionId:producer.actionId||producer.operationId,resultId,routeNumber:route.routeNumber};
  const d={id,type:'undoRoutePassage',windowSnapshotVersion:2,status:'available',series:s.series,gym:s.gym,playerId,resultId,
    phaseState:structuredClone(s.phaseState),
    before:routeTools.snapshot(game,resultId,playerId),after:routeTools.snapshot(next,resultId,playerId)};
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
  (next.state.log||=[]).unshift({id,playerId,type:c.command,action:'class',category:'classes',item:'Find a Passage · '+passageType+' · '+chosen.displayName,
    series:s.series,gym:s.gym,phase:'action',timestamp:now,undoable:true});
  if(!copySource)require('./class-actor-roles').commit(game,next,playerId,'sailor.treasure-island',d);
  (next.routeActionReceipts||=[]).push({id:requestId,userId,fingerprint,outcome});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next,outcome};
}
module.exports={options,execute,pool};
