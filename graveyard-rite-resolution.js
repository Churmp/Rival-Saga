'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const timing=require('./provisional-declaration-runtime.js'),effects=require('./token-control-effects.js'),identity=require('./pokemon-identity.js');
const seriesOrder=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
function advance(series,gym,count){let index=seriesOrder.indexOf(series)*9+Number(gym)-1+count;if(seriesOrder.indexOf(series)<0||!Number.isInteger(index))throw Error('Invalid effect expiration.');index=Math.min(index,80);return {series:seriesOrder[Math.floor(index/9)],gym:index%9+1};}
function apply(game,c,now){
 const s=game.state,session=s.actionServiceSessions?.find(v=>v.locationId==='graveyard'&&v.playerId===c.playerId&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active'),operation=timing.actionDecisionContext(s).operation;
 const rite=session?.rites?.find(r=>!['resolved','negated','canceled'].includes(r.status)),choice=rite?.choice;
 if(timing.phaseFor(s)!=='action'||!session?.sacrificeLocked||session.pendingEffectId||operation?.linkedFeatureSessionId!==session.id||operation.playerId!==c.playerId||rite?.id!==c.riteId||rite.status!=='targets'||!['badge-hex','move-seal','ability-seal','item-burial','lingering-hex','restrict-rite'].includes(choice?.family)||![1,2,3].includes(choice.tier))throw Error('This Rite is not awaiting targets in your active visit.');
 if(!Array.isArray(c.targetIds)||c.targetIds.length>3||c.targetIds.some(id=>typeof id!=='string'||!id||id.length>160)||new Set(c.targetIds).size!==c.targetIds.length)throw Error('Choose distinct valid targets.');
 const options={state:s,series:s.series,gym:Number(s.gym),phase:'action',seriesOrder,keyForSpecies:identity.pokemonRuleKey,now,makeId:()=>randomUUID()};
 const ceasefire=effects.ceasefireReason(s,choice.family==='restrict-rite'?'restrict':'');if(ceasefire)throw Error(ceasefire);
 const pool=choice.family==='lingering-hex'?effects.activeStatuses(s,options,status=>status.expiresAtSeries&&status.expiresAtGym&&(status.isCurse||/restrict|seal|hex|burial|ban/i.test(status.type))):(s.pokemonRecords||[]).filter(p=>(p.rosterType||'Active')==='Active'&&!['Released','Removed'].includes(p.status));
 const max=choice.family==='item-burial'?choice.tier:choice.family==='restrict-rite'&&choice.tier>1?2:choice.tier===2?2:1;
 const noTarget=pool.length<(choice.family==='restrict-rite'?max:1);
 if(c.targetIds.some(id=>!pool.some(p=>p.id===id))||(!noTarget&&(!c.targetIds.length||c.targetIds.length>max||(choice.family==='restrict-rite'&&c.targetIds.length!==max))))throw Error('Choose the required eligible targets.');
 const beforeSession=structuredClone(session),beforeStatuses=structuredClone(s.lingeringStatuses||[]),id=randomUUID();
 if(noTarget)session.results.push(choice.name+': no legal target selection remained; no effect applied.');
 else if(choice.family==='lingering-hex'){
  const selected=c.targetIds.map(id=>pool.find(s=>s.id===id));
  const negative=status=>!(['ban','restrict'].includes(status.type)&&effects.canonicalScopeRecord(status).applicationScope==='globalSpecies');
  const affected=[...new Set(selected.filter(negative).flatMap(status=>(s.pokemonRecords||[]).filter(p=>effects.statusAffectsPokemon(status,p,options)).map(p=>p.id)))];
  const guarded=require('./guardian-angel').prevent(s,{actorPlayerId:c.playerId,pokemonIds:affected,sourceId:c.requestId,choices:c.guardianChoices,now});
  if(guarded.pending){const error=Error('Choose the Pokémon Guardian Angel protects from extension.');error.guardianPending=guarded.pending;throw error;}
  for(const status of selected){
    const protectedIds=negative(status)?guarded.protectedIds.filter(id=>effects.statusAffectsPokemon(status,s.pokemonRecords.find(p=>p.id===id),options)):[];
    if(protectedIds.length){
      const original=structuredClone(status);
      original.id=randomUUID();original.targetPokemonId=protectedIds[0];original.applicationScope='selectedRosterInstances';original.selectedRosterInstanceIds=protectedIds;original.affectedRosterInstanceIds=protectedIds;original.excludedRosterInstanceIds=[];original.guardianExtensionSourceId=c.requestId;
      (s.lingeringStatuses||=[]).push(original);status.excludedRosterInstanceIds=[...new Set([...(status.excludedRosterInstanceIds||[]),...protectedIds])];
    }
    const expires=advance(status.expiresAtSeries,status.expiresAtGym,choice.tier===3?2:1);status.expiresAtSeries=expires.series;status.expiresAtGym=expires.gym;if(Number.isFinite(status.durationGyms))status.durationGyms+=choice.tier===3?2:1;session.results.push('Extended '+(status.name||status.type)+(protectedIds.length?' · Guardian Angel preserved the earlier expiry for '+protectedIds.length+' Pokémon.':''));
  }
 }else{
  const interception=effects.interceptEffectWithSubstitute(s,{sourceEffectId:id,sourcePlayerId:c.playerId,effectType:choice.family==='restrict-rite'?'restrict':choice.family,selectedTargetType:'pokemon',applicationScope:'selectedRosterInstances',selectedRosterInstanceIds:c.targetIds,affectedRosterInstanceIds:c.targetIds},options);
  const guarded=require('./guardian-angel').prevent(s,{actorPlayerId:c.playerId,pokemonIds:c.targetIds.filter(id=>!interception.excludedRosterInstanceIds.includes(id)),sourceId:c.requestId,choices:c.guardianChoices,now});
  if(guarded.pending){const error=Error('The threatened Trainer must choose Guardian Angel protection.');error.guardianPending=guarded.pending;throw error;}
  const excluded=new Set([...(interception.excludedRosterInstanceIds||[]),...guarded.protectedIds]);
  for(const target of c.targetIds){const p=pool.find(p=>p.id===target);if(excluded.has(target)){session.results.push(p.name+': '+choice.name+' blocked by protection.');continue;}
   const duration=choice.family==='ability-seal'?choice.tier:choice.family==='restrict-rite'&&choice.tier===3?2:1,expires=advance(s.series,s.gym,duration),permanent=choice.family==='badge-hex'&&choice.tier===3;
   const status={type:'graveyard-'+choice.family,name:choice.name,sourceType:'graveyard',sourceEffectId:id,actorPlayerId:c.playerId,targetPlayerId:p.trainerId,targetPokemonId:p.id,targetPokemonName:p.name,selectedTargetType:'pokemon',applicationScope:'selectedRosterInstances',affectedRosterInstanceIds:[p.id],duration:permanent?'permanent':'gym',durationGyms:permanent?null:duration,...(permanent?{}:{expiresAtSeries:expires.series,expiresAtGym:expires.gym,expiresAtPhase:'start'}),payload:{badgeRequirementIncrease:choice.family==='badge-hex'?1:0,maxMoves:choice.family==='move-seal'?(choice.tier===3?2:3):0,naturalAbilitiesOnly:choice.family==='ability-seal',cannotHoldItem:choice.family==='item-burial'}};
   if(choice.family==='restrict-rite')effects.createInstanceRestriction(s,{...status,selectedRosterInstanceIds:[p.id]},options);else effects.createStatus(s,status,options);
   session.results.push(p.name+': '+choice.name+' '+choice.tier);
  }
 }
 rite.status='resolved';rite.resolvedAt=now;rite.targetIds=[...c.targetIds];rite.serverResolved=true;
 (s.log||=[]).unshift({id,playerId:c.playerId,action:'graveyard',category:'action',type:'graveyard-rite-resolution',item:session.results.slice(beforeSession.results.length).join('\n'),series:s.series,gym:s.gym,phase:'action',timestamp:now,actionServiceSessionId:session.id,actionVisitId:session.actionVisitId,undoable:true,undoData:{actionType:'undoGraveyardResolution',playerId:c.playerId}});
 (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoGraveyardResolution',playerId:c.playerId,sessionId:session.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',beforeSession,afterSession:structuredClone(session),beforeStatuses,afterStatuses:structuredClone(s.lingeringStatuses||[])});
}
function reason(game,d){return !equal(game.state.actionServiceSessions?.find(v=>v.id===d.sessionId),d.afterSession)||!equal(game.state.lingeringStatuses||[],d.afterStatuses)?'Undo later Graveyard or status changes first.':'';}
function reverse(game,d){game.state.actionServiceSessions[game.state.actionServiceSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);game.state.lingeringStatuses=structuredClone(d.beforeStatuses);}
module.exports={apply,reason,reverse};
