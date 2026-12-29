'use strict';
const authority=require('./room-authority'),life=require('./interaction-situation-lifecycle');
const key=s=>`${s.series}:G${Number(s.gym)}`;
const source=s=>require('./team-rule-context').gymPartyModifier(s,'open-leads');
const eventId=s=>'open-leads:'+key(s);
function record(game){const r=game.openLeadLedger?.[key(game.state)];return r?.sourceId===source(game.state)?.id?r:null;}
function pool(state,playerId){
 const team=state.battleTeams?.[key(state)]?.[playerId];
 const available=new Set(require('./team-rule-context').battleRoster(state,playerId).map(p=>p.id));
 return team?.locked?(team.lockedSlots||[]).filter(s=>s.pokemonRecordId&&available.has(s.pokemonRecordId)):[];
}
function begin(game,now){
 const state=game.state,active=source(state),k=key(state);
 if(!active||record(game))return false;
 if(game.formatTeamLedger?.[k]&&game.formatTeamLedger[k].stage!=='completed')return false;
 if(!(state.players||[]).length||state.players.some(p=>!pool(state,p.id).length))throw Error('Every Trainer needs a finalized Party before choosing leads.');
 const playerIds=state.players.map(p=>p.id);
 game.openLeadLedger={...game.openLeadLedger,[k]:{sourceId:active.id,playerIds,choices:{},receipts:[]}};
 const event={id:eventId(state),sourceType:'open-lead-choice',actorPlayerId:playerIds[0],status:'open',series:state.series,gym:state.gym,
  phase:'battle',title:'Choose your lead',payload:{responsesAllowed:false},createdAt:now};
 life.syncActivity(event,{status:'awaitingRequiredChoice',actingPlayerId:playerIds[0],requiredAction:'Choose your lead.',blockingReason:'All Trainers choose privately, then reveal together.'},{now});
 (state.interactionEvents||=[]).push(event);(game.activity||=[]).push(structuredClone(event));
 state.liveTable={...state.liveTable,currentPendingEventId:event.id};return true;
}
function open(game,actor,c,now){
 const fail=(error,status=409)=>({ok:false,error,status});
 if(!actor?.userId)return fail('Sign in to open lead selection.',401);
 if(authority.ownerId(game)!==actor.userId&&!actor.isSiteAdmin)return fail('Only the room owner or a site administrator can open lead selection.',403);
 if(typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160)return fail('A request ID is required.',400);
 const state=game.state,k=key(state),phase=state.phaseState?.[k],meta=phase?.battlePhase,r=record(game);
 if(c.gymId!==k||!source(state))return fail('Open Leads is unavailable for this Gym.');
 if(r?.opening?.userId===actor.userId&&r.opening.requestId===c.requestId)return {ok:true,duplicate:true,game};
 if(r)return fail('Lead selection is already open.');
 if(c.expectedVersion!==game.version||phase?.currentPhase!=='battle'||meta?.substep!=='teamPreview'||!(meta.teamPreviewRevealedAt||meta.blindPreviewOpenedAt))
  return fail('Reveal Team Preview before opening lead selection.');
 if((meta.revisionWindows||[]).some(window=>!['confirmed','canceled'].includes(window.status))||
    (meta.revisionOperations||[]).some(operation=>!['RESOLVED','CANCELED'].includes(operation.status))||
    (state.interactionEvents||[]).some(event=>life.isBlocking(event)))return fail('Finish all Party changes and pending Preview effects before choosing leads.');
 const next={...game,state:{...state,interactionEvents:[...(state.interactionEvents||[])]},activity:[...(game.activity||[])],version:game.version+1,updatedAt:now};
 try{if(!begin(next,now))return fail('Finish all Party changes before choosing leads.');}catch(error){return fail(error.message);}
 record(next).opening={userId:actor.userId,requestId:c.requestId};
 return {ok:true,game:next};
}
function execute(game,userId,c,now){
 const fail=(error,status=409)=>({ok:false,error,status});
 if(!userId)return fail('Sign in to choose your lead.',401);
 if(!authority.controlledTrainerIds(game,userId).includes(c.playerId))return fail('This Trainer is not assigned to your account.',403);
 if(c.command!=='choose-open-lead'||![c.requestId,c.gymId,c.pokemonId].every(x=>typeof x==='string'&&x.trim()&&x.length<=160))return fail('Choose one Party Pokémon and a request identity.',400);
 const state=game.state,k=key(state),r=record(game),fingerprint=JSON.stringify([c.playerId,c.gymId,c.pokemonId]);
 if(!r)return fail('No lead choice is pending.');
 const prior=r.receipts.find(row=>row.userId===userId&&row.requestId===c.requestId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
 const phase=state.phaseState?.[k];
 if(c.expectedVersion!==game.version||c.gymId!==k||phase?.currentPhase!=='battle'||phase.battlePhase?.substep!=='teamPreview'||r.revealedAt)return fail('Choose your lead during the current post-preview window.');
 if((state.interactionEvents||[]).some(e=>e.id!==eventId(state)&&life.isBlocking(e)))return fail('Finish the pending choice first.');
 if(!pool(state,c.playerId).some(s=>s.pokemonRecordId===c.pokemonId))return fail('Choose a Pokémon from your finalized Party.');
 const saved=structuredClone(r);saved.choices[c.playerId]=c.pokemonId;
 const complete=saved.playerIds.every(id=>saved.choices[id]);
 if(complete&&saved.playerIds.some(id=>!pool(state,id).some(s=>s.pokemonRecordId===saved.choices[id])))return fail('A selected lead is unavailable. Its Trainer must revise the choice.');
 const next={...game,state:{...state,interactionEvents:(state.interactionEvents||[]).map(e=>e.id===eventId(state)?structuredClone(e):e),liveTable:{...state.liveTable}},
  activity:[...(game.activity||[])],openLeadLedger:{...game.openLeadLedger,[k]:saved}};
 const event=next.state.interactionEvents.find(e=>e.id===eventId(state));
 if(!event)return fail('The lead-choice event is missing.');
 if(complete){
  saved.revealedAt=now;saved.revealed=saved.playerIds.map(playerId=>{
   const slot=pool(state,playerId).find(s=>s.pokemonRecordId===saved.choices[playerId]);
   return {playerId,pokemonId:slot.pokemonRecordId,species:slot.selectedBattleSpecies||slot.pokemonName||''};
  });
  life.markResolved(event,{}, {now});if(next.state.liveTable.currentPendingEventId===event.id)next.state.liveTable.currentPendingEventId='';
 }else{
  const id=saved.playerIds.find(id=>!saved.choices[id]);event.actorPlayerId=id;
  life.syncActivity(event,{status:'awaitingRequiredChoice',actingPlayerId:id,requiredAction:'Choose your lead.'},{now});
 }
 next.activity=next.activity.map(e=>e.id===event.id?structuredClone(event):e);
 saved.receipts.push({userId,requestId:c.requestId,fingerprint});next.version=game.version+1;next.updatedAt=now;
 return {ok:true,game:next};
}
function lead(game,playerId){const r=record(game);return r?.revealedAt?r.choices[playerId]:null;}
function pending(game){return Boolean(source(game.state)&&!record(game)?.revealedAt);}
function lineupError(game,playerId,ids){
 if(!source(game.state))return '';
 if(pending(game))return 'Finish the private lead choices before preparing battle lineups.';
 return ids.includes(lead(game,playerId))?'':'The Gym lead must be included in every battle lineup.';
}
function publicLeads(game){
 return game.state&&record(game)?.revealed?.map(({playerId,species})=>({playerId,species}))||null;
}
function project(game,userId){
 if(!game.state||!source(game.state)||game.state.phaseState?.[key(game.state)]?.currentPhase!=='battle')return null;
 const k=key(game.state),r=record(game),format=game.formatTeamLedger?.[k],meta=game.state.phaseState[k].battlePhase;
 if(!r)return meta?.substep==='teamPreview'&&(!format||format.stage==='completed')?{gymId:k,waiting:true}:null;
 const controlled=authority.controlledTrainerIds(game,userId);
 return {gymId:k,revealed:Boolean(r.revealedAt),leads:publicLeads(game)||[],
  startedLineups:Object.fromEntries((game.battlePreparationReceipts||[]).filter(row=>row.gymId===k&&row.battleId&&row.lineups).map(row=>[row.battleId,structuredClone(row.lineups)])),
  trainers:r.playerIds.map(playerId=>({playerId,ready:Boolean(r.choices[playerId]),...(controlled.includes(playerId)?
   {selected:r.choices[playerId]||'',...(!r.revealedAt?{pool:pool(game.state,playerId).map(s=>({id:s.pokemonRecordId,name:s.selectedBattleSpecies||s.pokemonName||''}))}:{})}:{})}))};
}
function snapshotConflict(game,next){
 if(Object.hasOwn(next,'openLeadLedger')||Object.hasOwn(next,'openLeads'))return 'Lead choices require the server command.';
 if(!game.state||!source(game.state))return '';
 const k=key(game.state),r=record(game),phase=game.state.phaseState?.[k];
 if(phase?.currentPhase==='battle'&&!r?.revealedAt){
  const p=next.phaseState?.[k];
  if(key(next)!==k||p?.currentPhase!=='battle'||['rivalBattles','battleDataReporting'].includes(p.battlePhase?.substep))return 'Choose and reveal every lead before battling.';
  if(r&&!life.isBlocking(next.interactionEvents?.find(e=>e.id===eventId(game.state))))return 'Finish the lead-choice event through the server command.';
 }
 return '';
}
module.exports={source,record,open,execute,project,publicLeads,lead,pending,lineupError,snapshotConflict};
