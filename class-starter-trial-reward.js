'use strict';
const {randomUUID} = require('node:crypto');
const {isDeepStrictEqual: equal} = require('node:util');
const timing = require('./provisional-declaration-runtime');
const trials={
  'starter-trial':{label:'Starter Trial',field:'starterTrials',undo:'undoStarterTrialReward',levels:2},
  'partner-bond':{label:'Partner Bond',field:'partnerBonds',undo:'undoPartnerBondReward',levels:2},
  'dragon-trial':{label:'Dragon Trial',field:'dragonTrials',undo:'undoDragonTrialReward',levels:3}
};
// Earlier Starter Trial and Partner Bond callers use a boolean selector.
const kindOf=variant=>typeof variant==='string'?variant:variant?'partner-bond':'starter-trial';
const pending = (s,p,kind) => p[trials[kind].field]?.find(row => row.rewardStatus === 'pending' && row.playerId === p.trainerId && row.series === s.series && Number(row.gym) === Number(s.gym));
function recipients(s, playerId,variant=false) {
  if (!s || timing.phaseStateRecord(s)?.flowState !== 'endGym') return [];
  const kind=kindOf(variant);
  return (s.pokemonRecords || []).filter(p => p.trainerId === playerId && pending(s,p,kind));
}
function reward(s,p,kind,kos){
  const bond=kind==='partner-bond';
  return {levels:bond&&kos<3?1:trials[kind].levels,
    moves:bond&&kos<6?[]:require('./class-feed-flame').eggMoves(s,p)};
}
function view(game,playerId,variant=false) {
  const kind=kindOf(variant);
  return recipients(game.state,playerId,kind).map(p => {
    const trial=pending(game.state,p,kind);
    const {levels,moves}=reward(game.state,p,kind,trial.kos);
    return {playerId, pokemonId:p.id, name:p.currentSpecies || p.name,moves,
      ...(kind==='dragon-trial'?{dragonTrial:true,levels,...(trial.roleId?{actorRole:true}:{})}:kind==='partner-bond'?{partnerBond:true,levels}:{})};
  });
}
function execute(game,userId,c,now) {
  const kind=c.command??'starter-trial';
  const fail = (error,status=409) => ({ok:false,status,error});
  if(!Object.hasOwn(trials,kind))return fail('Choose a valid trial.',400);
  const {label,field,undo}=trials[kind];
  if (!userId || !require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId)) return fail('Only the owning trainer may choose a '+label+' reward.',403);
  if (typeof c.requestId !== 'string' || !c.requestId.trim() || c.requestId.length > 160 || typeof c.move !== 'string' || typeof c.pokemonId !== 'string') return fail('Choose a valid '+label+' reward.',400);
  const fingerprint = JSON.stringify([...(kind==='starter-trial'?[]:[kind]),c.playerId,c.pokemonId,c.move]);
  const prior = game.starterTrialReceipts?.find(row => row.userId === userId && row.requestId === c.requestId);
  if (prior) return prior.fingerprint === fingerprint ? {ok:true,duplicate:true,game} : fail('This request belongs to another '+label+' choice.');
  if (c.expectedVersion !== game.version || timing.blockingActivity(game.state)) return fail('Refresh and finish pending interactions before choosing the reward.');
  const s = game.state, p = recipients(s,c.playerId,kind).find(mon => mon.id === c.pokemonId);
  if (!p) return fail('This Pokémon has no pending '+label+' reward.');
  const trial = pending(s,p,kind), {levels,moves:options}=reward(s,p,kind,trial.kos);
  if (options.length ? !options.some(m => m.name === c.move) : c.move !== '') return fail('Choose an available Egg Move.');
  const id = kind+'-reward:' + randomUUID();
  const base = {sourceType:'class-'+kind,sourceName:label,sourceEffectId:id,sourcePlayerId:c.playerId,
    ...(trial.roleId?{roleId:trial.roleId,roleOrigin:trial.roleOrigin}:{}),
    classInstanceId:trial.classInstanceId,pokemonRecordId:p.id,duration:'permanent',status:'active',clearable:true,series:s.series,gym:s.gym,createdAt:now};
  const change = {pokemonId:p.id,remove:[],add:[{...base,id:id+':level',type:'levelBonus',amount:levels,label:label+' +'+levels+' Level'+(levels===1?'':'s')}]};
  if (c.move) change.add.push({...base,id:id+':move',type:'moveGrant',mode:'specific-moves',moveNames:[c.move],sourceLabel:label,label:label+': '+c.move});
  const next = {...game,state:require('./perk-party-levels').apply(s,[change])};
  const updated = next.state.pokemonRecords.find(mon => mon.id === p.id);
  updated[field] = p[field].map(row => row === trial ? {...row,rewardStatus:'received',move:c.move} : row);
  const decision = {type:undo,id,playerId:c.playerId,pokemonId:p.id,series:s.series,gym:s.gym,status:'available',before:structuredClone(p),after:structuredClone(updated)};
  require('./trainer-coin-progress').captureCustomizationChanges(next.state,decision,[change],now);
  // Each Pokémon keeps its own reward and choice. The Gym End trigger is shared.
  // A saved first choice can predate grouping and use its decision ID for the tax.
  const earlier=game.undoFoundation?.decisions?.find(d=>d.type===decision.type && d.status==='available' &&
    d.series===s.series && d.gym===s.gym && d.playerId===c.playerId && pending(s,d.before,kind)?.sourceId===trial.sourceId);
  decision.taxApplicationId=earlier?.taxApplicationId || earlier?.id || id;
  try {
    const tax=require('./perk-tax-collector').collect(next,[{buff:change.add[0],pokemonId:p.id,
      effectName:label,applicationId:decision.taxApplicationId}],now);
    if(tax)decision.taxCollector=tax;
    require('./class-copy-customization').captureChanges(next,[change],now);
  }
  catch (error) { return fail(error.message); }
  next.state.log = [{id,type:kind+'-reward',action:'class',category:'classes',playerId:c.playerId,playerIds:[c.playerId],
    series:s.series,gym:s.gym,phase:'shop',timestamp:now,undoable:true,item:(trial.roleId?'Actor · '+label+' · ':'')+p.name+' gained '+levels+' Level'+(levels===1?'':'s')+(c.move?' and learned '+c.move:'')+'.'},...(next.state.log || [])];
  next.undoFoundation = {requests:[],receipts:[],...game.undoFoundation,decisions:[...(game.undoFoundation?.decisions || []),decision]};
  next.starterTrialReceipts = [...(game.starterTrialReceipts || []),{userId,requestId:c.requestId,fingerprint}];
  next.version++; next.updatedAt = now;
  return {ok:true,game:next};
}
function reason(game,d) {
  if(d.taxCollector){
    const decisions=game.undoFoundation?.decisions || [], index=decisions.findIndex(row=>row.id===d.id);
    if(index>=0 && decisions.slice(index+1).some(other=>other.status==='available' && other.type===d.type &&
      other.taxApplicationId===(d.taxApplicationId || d.id)))return 'Undo the other Pokémon’s trial reward before refunding the shared payment.';
  }
  return game.state.series === d.series && game.state.gym === d.gym && equal(game.state.pokemonRecords.find(p=>p.id===d.pokemonId),d.after) ? '' : 'Undo later changes to the reward Pokémon first.';
}
function reverse(game,d) {
  game.state.pokemonRecords = game.state.pokemonRecords.map(p=>p.id===d.pokemonId ? structuredClone(d.before) : p);
}
module.exports = {recipients,view,execute,reason,reverse};
