'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const perks=require('./perk-runtime');
const declaration=require('./perk-referee-declaration');
const timing=require('./provisional-declaration-runtime');
const estate=require('./temporary-action-estate');
const isRoot=e=>e?.sourceType==='perk-activation'&&e.payload?.tokenId==='birthright'&&e.payload.perkId==='birthright';
const uses=(s,id)=>perks.recoverConsumables(s,id,'birthright','Birthright',1,'B');
function candidates(s,id){
  return require('./temporary-action-options').estatePokemon(s,id).filter(p=>(p.rosterType||'Active')==='Active'&&
    s.pokemonRecords.filter(m=>m.id===p.id).length===1);
}
function prepare(game,d,now){
  const s=game.state,eligible=candidates(s,d.playerId);
  if(!eligible.some(p=>p.id===d.pokemonId)||!eligible.some(p=>p.id===d.targetPokemonId))
    throw Error('Choose two available Pokémon on your Active Roster.');
  const player=s.players.find(p=>p.id===d.playerId);
  const donor=require('./roster-commands').releaseTarget(game,d.playerId,d.pokemonId);
  if(donor.unrecoverable)throw Error('Choose a donor eligible for an ordinary release.');
  const result=estate.prepare(game,player,d,now);
  const {hardForbidden}=require('./encounter-customization-rules');
  // A donor's exceptional access cannot bypass forbidden customization rules.
  for(const pool of [result,...result.addedAccess]){
    pool.moveNames=(pool.moveNames||[]).filter(name=>!hardForbidden('move',name));
    pool.abilityNames=(pool.abilityNames||[]).filter(name=>!hardForbidden('ability',name));
  }
  result.addedAccess=result.addedAccess.filter(g=>g.moveNames.length||g.abilityNames.length);
  if(!result.moveNames.length||!result.abilityNames.length)throw Error('This donor cannot grant a legal Move and Ability pool.');
  return result;
}
function open(game,{playerId,assignmentId,pokemonId,targetPokemonId},now){
  const s=game.state;
  if(timing.phaseFor(s)!=='action')throw Error('Birthright is available during the Action Phase.');
  declaration.requireOrdinaryWindow(game,playerId);
  const use=uses(s,playerId).find(a=>a.id===assignmentId);
  const rows=(s.perkSystem?.assignments||[]).filter(a=>a.id===assignmentId);
  if(!use||rows.length>1)throw Error('Choose an available Birthright.');
  const activityId='birthright:'+randomUUID();
  const d={activityId,playerId,assignmentId,pokemonId,targetPokemonId,previousAssignment:structuredClone(rows[0]||null)};
  const {donor,recipient}=prepare(game,d,now);
  d.use=perks.spendConsumable(s,s.players.find(p=>p.id===playerId),use);
  (game.birthrightDeclarations||={})[activityId]=d;
  declaration.publishInSourceWindow(game,d,recipient,{title:'Birthright',tokenName:'Birthright',tokenId:'birthright',
    logType:'birthright',undoType:'undoBirthrightDeclaration',payload:{perkId:'birthright',assignmentId,donorId:pokemonId},
    message:'Respond before '+donor.name+' is released to grant Inheritance to '+recipient.name+'.',
    summary:'Declared Birthright to release '+donor.name+' and grant Inheritance to '+recipient.name+'.'},now);
}
function verify(game,event){
  const d=game.birthrightDeclarations?.[require('./referee-teleport').consumptionEventId(game,event)],p=event.payload;
  if(!d||!isRoot(event)||d.playerId!==event.actorPlayerId||d.playerId!==p.targetPlayerId||d.playerId!==event.targetPlayerId||
    d.assignmentId!==p.assignmentId||d.pokemonId!==p.donorId||d.targetPokemonId!==p.targetPokemonId)
    throw Error('The Birthright declaration changed.');
  return d;
}
function shelter(game,id){
  const decisions=game.undoFoundation?.decisions||[];
  const start=decisions.find(d=>d.status==='available'&&d.continuation?.birthright===id);
  if(!start)return;
  const finish=decisions.find(d=>d.status==='available'&&d.after?.id===start.after.id&&d.birthrightResult);
  return finish?.birthrightResult||'pending';
}
function resolve(game,state,event,now){
  const status=shelter(game,event.id);
  const d={...verify(game,event),...(typeof status==='object'?status:{})};
  if(status==='claimed')return {result:'negated',reason:'Rescue Shelter intercepted the donor. No Inheritance was granted.'};
  if(status==='pending')throw Error('Finish Rescue Shelter first.');
  let prepared;
  try{prepared=prepare({...game,state},d,now);}
  catch(error){return {result:'noEffect',reason:error.message};}
  if(!status&&require('./class-shelter-release').canOffer(state,prepared.donor,'birthright'))
    return {result:'birthrightShelter',reason:'Resolve Rescue Shelter before releasing the donor.'};
  const outcome=estate.commit(state,prepared,state.players.find(p=>p.id===d.playerId),event.id,now,'Birthright',0);
  return {result:'resolved',reason:outcome.summary,statusIds:[],resultData:{releasedPokemonIds:[d.pokemonId],targetPokemonId:d.targetPokemonId}};
}
function offer(game,event,now){
  const next=structuredClone(game),d=verify(next,event);
  const donor=next.state.pokemonRecords.find(p=>p.id===d.pokemonId);
  if(!require('./class-shelter-release').open(next,{command:'birthright'},donor,'',event.id,now,{birthright:event.id}))
    throw Error('The release opportunity changed.');
  return next;
}
function reason(game,decision){
  const event=game.state.interactionEvents?.find(e=>e.id===decision.activityId);
  if(event?.status!=='open'||event.responses?.length||shelter(game,event.id))return 'Undo later Referee choices first.';
  const d=verify(game,event),rows=game.state.perkSystem.assignments.filter(a=>a.id===d.assignmentId);
  if(rows.length!==1||!equal(rows[0],d.use.after)||!equal(game.state.players.find(p=>p.id===d.playerId)?.perks,d.use.afterNames)||
    game.state.players.some(p=>p.id!==d.playerId&&perks.sources(game.state,p.id,'birthright').length))return 'Undo later Birthright changes first.';
  return '';
}
function reverse(game,decision){
  const why=reason(game,decision);if(why)throw Error(why);
  const d=game.birthrightDeclarations[decision.activityId],rows=game.state.perkSystem.assignments;
  const index=rows.findIndex(a=>a.id===d.assignmentId);
  if(d.previousAssignment)rows[index]=structuredClone(d.previousAssignment);else rows.splice(index,1);
  game.state.players.find(p=>p.id===d.playerId).perks=structuredClone(d.use.beforeNames);
  declaration.remove(game,d.activityId);
  delete game.birthrightDeclarations[d.activityId];
}
module.exports={open,verify,isRoot,resolve,offer,prepare,candidates,reason,reverse};
