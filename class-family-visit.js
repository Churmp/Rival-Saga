'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const timing=require('./provisional-declaration-runtime');
const legacy=require('./legacy-roster');
const lucky=require('./perk-lucky-break'),comparison=require('./legacy-lucky-break');
const commands=['family-visit-choose',...comparison.commands.map(cmd=>'family-visit-'+cmd)];
const drawRef=(playerId,opportunityId)=>({playerId,id:'family-visit:'+opportunityId});
const pool=(g,id)=>require('./class-acquisition-legacy').archivePool(g,id,'battle-box');
const key=(s,id)=>JSON.stringify(['family-visit',s.series,Number(s.gym),id]);
function current(game,id){return game.familyVisits?.[key(game.state,id)];}
function eligible(game,id){
  return game.state && timing.phaseFor(game.state)==='action' && !current(game,id) &&
    !!require('./class-ability-source').forAbility(game.state,id,'winstrate-family.family-visit')?.record;
}
function view(game,id){
  if(!game.state)return null;
  const visit=current(game,id);
  if(visit && !visit.pokemonId){
    const result={playerId:id,opportunityId:visit.opportunityId,options:visit.options};
    if(visit.luckyBreak?.stage==='comparing'){
      const rerollId=game.legacyReplay[visit.luckyBreak.key];
      const pokemon=game.state.pokemonRecords.find(p=>p.id===rerollId);
      result.comparison={index:visit.luckyBreak.index,reroll:pokemon&&{id:rerollId,name:pokemon.name}};
    }else if(visit.luckyEligible&&!visit.luckyBreak&&lucky.availableForPlayer(game.state,id))result.canCompare=true;
    return result;
  }
  if(!eligible(game,id))return null;
  try{return pool(game,id).length ? {playerId:id,available:true} : null;}catch{return null;}
}
function open(game,id,opportunityId){
  if(!eligible(game,id))throw Error('Family Visit requires an active Winstrate Family and an unused Gym visit.');
  const candidates=pool(game,id), replayKey=key(game.state,id);
  if(!candidates.length)throw Error('There are no eligible Pokémon in your Battle Box.');
  const ids=legacy.drawOffer(candidates,3,undefined,game.legacyReplay?.[replayKey]||[]);
  (game.legacyReplay||={})[replayKey]=ids;
  const options=ids.map(id=>({id,name:candidates.find(p=>p.id===id).name}));
  const visit={opportunityId,options};
  if(candidates.length>ids.length&&lucky.availableForPlayer(game.state,id))visit.luckyEligible=true;
  (game.familyVisits||={})[replayKey]=visit;
}
function compare(game,c,now,visit,receipt){
  const s=game.state,playerId=c.playerId,sourceKey=key(s,playerId);
  const command=c.command.slice('family-visit-'.length);
  const next={...game,legacyReplay:{...game.legacyReplay}};
  const offer={...structuredClone(visit),offerIds:visit.options.map(o=>o.id)};
  const candidates=pool(game,playerId);
  comparison.compare(next,offer,{...c,command},candidates,sourceKey);
  const after={...visit,luckyBreak:offer.luckyBreak,options:offer.offerIds.map(id=>
    visit.options.find(o=>o.id===id)||{id,name:candidates.find(p=>p.id===id).name})};
  const using=command==='lucky-break';
  next.state=using?lucky.spendWheel(s,drawRef(playerId,c.opportunityId)):{...s};
  next.familyVisits={...game.familyVisits,[sourceKey]:after};
  const id=randomUUID(),outcome={opportunityId:c.opportunityId};
  const decision={id,type:'undoRouteFamilyVisit',status:'available',series:s.series,gym:s.gym,playerId,
    opportunityId:c.opportunityId,phaseState:structuredClone(s.phaseState),comparison:command,
    before:structuredClone(visit),after:structuredClone(after)};
  next.state.log=[{id,type:c.command,action:'perk',category:'perks',playerId,series:s.series,gym:s.gym,phase:'action',
    item:using?'Used Lucky Break on Family Visit.':'Kept a Lucky Break result for Family Visit.',timestamp:now,undoable:true},...(s.log||[])];
  next.routeActionReceipts=[...(game.routeActionReceipts||[]),{...receipt,outcome}];
  next.undoFoundation={requests:[],receipts:[],...game.undoFoundation,decisions:[...(game.undoFoundation?.decisions||[]),decision]};
  next.version++;next.updatedAt=now;
  return {ok:true,game:next,outcome};
}
function choose(game,userId,c,now){
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the owning trainer can choose this Pokémon.');
  if(!commands.includes(c.command)||Object.keys(c).some(k=>!['command','requestId','expectedVersion','clientId','playerId','opportunityId','pokemonId'].includes(k)))
    return fail(400,'Invalid Family Visit choice.');
  if(![c.requestId,c.playerId,c.opportunityId,c.pokemonId].every(v=>typeof v==='string'&&v.length&&v.length<=160))return fail(400,'Invalid Family Visit choice.');
  const fingerprint=JSON.stringify([c.command,c.playerId,c.opportunityId,c.pokemonId]);
  const prior=game.routeActionReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game,outcome:prior.outcome}:fail(409,'Request already used.');
  if(!Number.isInteger(c.expectedVersion)||game.version!==c.expectedVersion)return fail(409,'Refresh before choosing.');
  const s=game.state,visit=current(game,c.playerId);
  if(timing.phaseFor(s)!=='action'||timing.blockingActivity(s)||!visit||visit.opportunityId!==c.opportunityId||visit.pokemonId||
     !visit.options.some(o=>o.id===c.pokemonId))return fail(409,'Choose from your pending Family Visit.');
  try{
    if(c.command!=='family-visit-choose')return compare(game,c,now,visit,{id:c.requestId,userId,fingerprint});
    if(visit.luckyBreak?.stage==='comparing')throw Error('Finish Lucky Break before retrieval.');
    const before=pool(game,c.playerId).find(p=>p.id===c.pokemonId);
    if(!before)throw Error('Restore the offered Battle Box Pokémon first.');
    const state=legacy.retrieve(s,c.playerId,c.pokemonId),pokemon=state.pokemonRecords.find(p=>p.id===c.pokemonId);
    const payments=require('./insurance-fraud').applyRosterEntry(state,pokemon,now);
    const id=randomUUID(),outcome={opportunityId:c.opportunityId,pokemonId:c.pokemonId};
    const decision={id,type:'undoRouteFamilyVisit',status:'available',series:s.series,gym:s.gym,playerId:c.playerId,opportunityId:c.opportunityId,
      phaseState:structuredClone(s.phaseState),before:structuredClone(before),after:structuredClone(pokemon),payments:structuredClone(payments)};
    (state.log||=[]).unshift({id,type:'family-visit',action:'class',category:'classes',playerId:c.playerId,item:'Family Visit: '+pokemon.name+' joined the Active Roster.',series:s.series,gym:s.gym,phase:'action',timestamp:now,undoable:true});
    const next={...game,state,version:game.version+1,updatedAt:now,familyVisits:{...game.familyVisits,[key(s,c.playerId)]:{...visit,pokemonId:pokemon.id}},
      routeActionReceipts:[...(game.routeActionReceipts||[]),{id:c.requestId,userId,fingerprint,outcome}],
      undoFoundation:{requests:[],receipts:[],...game.undoFoundation,decisions:[...(game.undoFoundation?.decisions||[]),decision]}};
    require('./acquisition-history').record(game,next,'family-visit',decision);
    return {ok:true,game:next,outcome};
  }catch(error){return fail(409,error.message);}
}
function reason(game,d){
  const s=game.state,visit=current(game,d.playerId);
  const action=s.v2?.actionPhaseBySeriesId?.[s.series]?.actions?.find(row=>row.opportunityId===d.opportunityId);
  if(action?.acquisitionId)return 'Undo the normal Route acquisition before the Family Visit retrieval.';
  if(d.comparison)return equal(visit,d.after)?'':'Undo later Family Visit choices first.';
  if(visit?.opportunityId!==d.opportunityId||visit.pokemonId!==d.after.id||!equal(s.pokemonRecords.find(p=>p.id===d.after.id),d.after))
    return 'Undo later changes to the retrieved Pokémon first.';
  if(d.payments.length && (s.players.find(p=>p.id===d.playerId)?.balance!==d.payments.at(-1).balanceAfter||
    d.payments.some(row=>!equal(s.moneyLedger?.find(e=>e.id===row.id),row))))return 'Undo later Insurance Fraud payments or spending first.';
  const {selectionReferencesPokemon}=require('./team-rule-context');
  if(selectionReferencesPokemon(s.teambuilder,d.after.id)||selectionReferencesPokemon(s.battleTeams?.[s.series+':G'+s.gym],d.after.id))return 'Remove the retrieved Pokémon from team selections before undo.';
  return '';
}
function reverse(game,d){
  if(d.comparison){
    if(d.comparison==='lucky-break')game.state=lucky.restoreWheel(game.state,drawRef(d.playerId,d.opportunityId));
    game.familyVisits[key(game.state,d.playerId)]=structuredClone(d.before);
    return;
  }
  const s=game.state;
  s.pokemonRecords=s.pokemonRecords.map(p=>p.id===d.after.id?structuredClone(d.before):p);
  if(d.payments.length){
    s.players.find(p=>p.id===d.playerId).balance=d.payments[0].balanceBefore;
    s.moneyLedger=s.moneyLedger.filter(row=>!d.payments.some(p=>p.id===row.id));
  }
  require('./team-rule-context').syncOwnershipLists(s,d.playerId);
  delete current(game,d.playerId).pokemonId;
}
module.exports={commands,open,current,key,view,choose,reason,reverse};
